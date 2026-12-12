"""CAP-ROOM-PLAN: a few computer front offices plan their summer around one named free agent.

Why: in hands-off runs almost no team had cap room when the market opened (none in summer 2027, two in 2028), so a
good player who changed teams signed near the mid-level exception whatever he was worth. Real teams plan for this:
before the market they name a target, work out the room he needs, and clear it (renouncing holds, sending out bench
salary with a second-round pick), or arrange a sign-and-trade when room is out of reach. A few teams a summer, not
everyone. This module wires the game's existing pieces into that plan:

- **When:** once a summer, as the team leaves the after-draft checklist for the market
  (``play.open_free_agency_from_re_signing``, the one gate every save passes, the day after the draft). Options,
  qualifying offers and the computer teams' re-signings are done, so the market's free agents are known.
- **Targets:** unrestricted free agents of ``TARGET_MINUTES``+ projected minutes (or ``TARGET_MIN_MINUTES``+ and
  good enough to start: on-court value ``TARGET_VALUE``+), ``TARGET_MAX_AGE`` or younger,
  asking at least ``ASK_OVER_MLE`` times the full mid-level (a team over the cap can't sign him). The price is the
  market's own ask rule (``play.opening_market`` and ``play.free_agency_initial_ask``, the number the market seeds
  the next day).
- **Who wants him:** computer teams; contending and rising teams for anyone, rebuilding and retooling teams only for
  players ``YOUNG_AGE`` or younger. Not his old team (it has his Bird rights), not a team with a hard cap. He must be
  an upgrade on the team's fifth-best player (on-court value), the owner's tax plan (``payroll_plan.payroll_check``)
  must accept his price, and the pair is scored by the market's fit (``contract_ai.signing_fit_score``) and the upgrade.
- **The path, cheapest first:** ``room`` (it already has the room), ``renounce`` (give up holds on its free agents
  outside the rotation, and on its own free agents clearly worse than the target), ``clear`` (up to ``MAX_DUMPS``
  bench contracts sent with second-round picks to a computer team that ends under the tax line and whose trade logic
  accepts; then the renounces), ``sign_and_trade`` (room out of reach but his old team holds his Bird rights: the
  planner goes first among receivers in ``sign_and_trade.ai_pass`` and skips the daily chance draw).
- **Rare and motivated:** a team plans at all only on a seeded draw (``PLAN_CHANCE``, more for an urgent office or
  one known to chase stars, less for a patient one); one target per team and one planner per target; at most
  ``MAX_PLANS`` plans a summer, ``MAX_CLEARING`` of them clearing salary.
- **During the market** (``guarded_planners``): through market day ``GUARD_DAYS``, while its target is unsigned, a
  planner with room bids on him first (``play.ai_free_agency_suitors``), does not bid on other teams' free agents (its
  own, with Bird rights, are fine), and is not used as the recipient of another team's salary dump.

Deterministic: one seeded draw per team per summer (``_hash``), no shared random stream. ``ENABLED = False`` turns
every hook into a no-op (the comparison runs use it).
"""
from __future__ import annotations

import hashlib
from typing import Any

ENABLED = True

MAX_PLANS = 6
MAX_CLEARING = 3
PLAN_CHANCE = 0.40
TARGET_MINUTES = 24.0
TARGET_VALUE = 62.0               # ...or a player good enough to start (on-court value) in a smaller role
TARGET_MIN_MINUTES = 18.0
TARGET_MAX_AGE = 33.0
YOUNG_AGE = 26.0
ASK_OVER_MLE = 1.25
KEEP_HOLD_MINUTES = 18.0          # play.AI_KEEP_HOLD_MINUTES: a rotation free agent's hold is kept...
KEEP_HOLD_VALUE_GAP = 6.0         # ...unless he is this much worse (on-court value) than the target
DUMP_MAX_MINUTES = 22.0
DUMP_MIN_SALARY = 3_000_000
MAX_DUMPS = 2
RECIPIENTS_TRIED = 4
RECIPIENT_TAX_MARGIN = 1_000_000
MIN_SCORE = 70.0                  # a plan that costs anything (renounces, dumps, a sign-and-trade) needs fit + upgrade
STAR_FIRST_VALUE = 70.0           # a contender may add a first-round pick to clear room for a player this good
GUARD_DAYS = 3
SUITOR_BONUS = 40.0
ROOM_KINDS = {"room", "renounce", "clear"}


def _hash(*parts: Any) -> float:
    digest = hashlib.sha256(":".join(str(p) for p in parts).encode("utf-8")).hexdigest()
    return int(digest[:8], 16) / 0xFFFFFFFF


def _m(dollars: float) -> float:
    return round(float(dollars) / 1e6, 1)


def summer_year(save: dict[str, Any]) -> str:
    """The calendar year of the summer this save is in (the season's ending year)."""
    return str(int(str((save.get("meta") or {}).get("season") or "2026-27")[:4]) + 1)


def summer_record(save: dict[str, Any], year: str | None = None) -> dict[str, Any] | None:
    return (save.get("summer_plans") or {}).get(str(year or summer_year(save)))


# ---------------------------------------------------------------------------------------------------------------------
# Making the plans

def plan_chance(office: dict[str, Any] | None) -> float:
    """A team's chance to plan its summer around a target: PLAN_CHANCE, more for an urgent office or one known to chase
    stars, less for a patient one (front_office traits)."""
    if not office:
        return PLAN_CHANCE
    from .front_office import has_bias, urgency_level
    chance = PLAN_CHANCE + 0.15 * urgency_level(office)
    if has_bias(office, "chases_stars"):
        chance += 0.15
    if float(office.get("patience") or 50) >= 70:
        chance -= 0.10
    return max(0.15, min(0.75, chance))


def market_price_millions(active: dict[str, Any], save: dict[str, Any], player: dict[str, Any],
                          market: dict[str, Any]) -> float:
    """His asking price when the market opens: the ask already on file, else the market's own seeding rule
    (``play.opening_market``, FA-OPENING-ASKS)."""
    from .play import free_agency_initial_ask, opening_market
    asks = (save.get("free_agency_state") or {}).get("player_asks_millions") or {}
    if player["id"] in asks:
        return float(asks[player["id"]])
    return float(free_agency_initial_ask(player, opening_market(active, save, player, market)))


def _room_after(payroll: dict[str, Any], drop_hold_ids: set[str], drop_salaries: list[float], season: str) -> float:
    """Cap room on July 1 after renouncing these holds and trading away these salaries (each departure below 12 players
    adds an empty-spot charge)."""
    from .cap_ledger import MINIMUM_ROSTER_FOR_CAP, minimum_salary
    holds = [h for h in payroll["holds"] if h["player_id"] not in drop_hold_ids]
    counted = payroll["roster_count"] - len(drop_salaries) + len(holds)
    empty = max(0, MINIMUM_ROSTER_FOR_CAP - counted)
    cap_payroll = (payroll["tax_payroll"] - sum(drop_salaries) + sum(float(h["amount"]) for h in holds)
                   + empty * float(minimum_salary(season, 0)))
    return float(payroll["lines"]["salary_cap"]) - cap_payroll


def _dump_choice(dumpable: list[tuple[float, float, str]], payroll: dict[str, Any], drop_holds: set[str],
                 need: float, season: str) -> list[tuple[float, float, str]] | None:
    """The cheapest set of at most MAX_DUMPS bench contracts whose departure opens ``need`` of room: one contract if
    one is enough (the smallest that is), else the pair with the least salary."""
    singles = [d for d in dumpable if _room_after(payroll, drop_holds, [d[1]], season) >= need]
    if singles:
        return [min(singles, key=lambda d: (d[1], d[0]))]
    if MAX_DUMPS < 2:
        return None
    best = None
    for i in range(len(dumpable)):
        for j in range(i + 1, len(dumpable)):
            pair = [dumpable[i], dumpable[j]]
            if _room_after(payroll, drop_holds, [p[1] for p in pair], season) >= need:
                total = pair[0][1] + pair[1][1]
                if best is None or total < best[0]:
                    best = (total, pair)
    return best[1] if best else None


def plan_summer(canonical: dict[str, Any], save: dict[str, Any], *, seed: int = 1) -> dict[str, Any] | None:
    """Make and carry out this summer's plans (once a summer). Returns the summer's record, or None."""
    if not ENABLED:
        return None
    from .save import is_league_save
    if not is_league_save(save):
        return None
    year = summer_year(save)
    if summer_record(save, year) is not None:
        return summer_record(save, year)
    record = {"made_on": str((save.get("state") or {}).get("current_date") or ""), "plans": [], "considered": 0}
    save.setdefault("summer_plans", {})[year] = record
    shared: dict[str, Any] = {}    # the league with trade context, built once and reused until a trade changes it
    plans = choose_plans(canonical, save, seed=seed, shared=shared)
    record["considered"] = plans.pop("considered", 0)
    for plan in plans["plans"]:
        carry_out(canonical, save, plan, plans["plans"], shared=shared)
        record["plans"].append(plan)
    return record


def choose_plans(canonical: dict[str, Any], save: dict[str, Any], *, seed: int = 1,
                 log: list[dict[str, Any]] | None = None, shared: dict[str, Any] | None = None) -> dict[str, Any]:
    """Name this summer's targets and each planner's path (nothing is changed in the save). ``log``: when given, every
    team-target pair that was weighed and why it was dropped (for reports)."""
    from . import cap_ledger
    from .contract_ai import signing_fit_score
    from .front_office import office
    from .offseason_decisions import restricted_player_ids
    from .payroll_plan import payroll_check, team_phase
    from .play import canonical_free_agent_market_by_id, player_already_has_accepted_offer
    from .save import canonical_with_save, display_minutes_projection, human_controlled_team_ids
    from .transactions import (fallback_asset_valuation, goat_exception_player, recently_traded_player_ids,
                               with_transaction_context)

    active = with_transaction_context(canonical_with_save(canonical, save))
    if shared is not None:
        shared["active"] = active
    season = cap_ledger.cap_year(save)
    start = int(season[:4])
    july = f"{start}-07-01"
    today = str((save.get("state") or {}).get("current_date") or july)
    year = summer_year(save)
    humans = human_controlled_team_ids(save)
    players = {p["id"]: p for p in active.get("players", [])}
    values = {v["player_id"]: v for v in active.get("player_asset_valuations", [])}

    def on_court(pid: str) -> float:
        row = values.get(pid) or fallback_asset_valuation(players.get(pid) or {"id": pid})
        return float(row.get("on_court_value") or row.get("player_value") or 0.0)

    restricted = restricted_player_ids(save)
    rights: dict[str, str] = {}
    expiring = str((save.get("meta") or {}).get("season") or "")   # the season whose contracts just ended
    for right in save.get("re_signing_rights", []) or []:
        if str(right.get("season")) == expiring:
            rights.setdefault(str(right.get("player_id")), str(right.get("team_id")))
    market = canonical_free_agent_market_by_id(canonical)
    mle = float(cap_ledger.exception_amount("non_taxpayer_mle", season))

    targets = []
    for pid in sorted(save.get("free_agent_player_ids") or []):
        player = players.get(pid)
        if not player or pid in restricted or player_already_has_accepted_offer(save, pid):
            continue
        minutes = display_minutes_projection(player)
        age = float(player.get("display_age", player.get("age")) or 27)
        value = on_court(pid)
        if age > TARGET_MAX_AGE or minutes < TARGET_MIN_MINUTES or (minutes < TARGET_MINUTES and value < TARGET_VALUE):
            continue
        try:
            ask = market_price_millions(active, save, player, market.get(pid) or {})
        except (KeyError, ValueError, TypeError):
            continue
        if ask * 1e6 < ASK_OVER_MLE * mle:
            continue
        targets.append({"player": player, "ask": ask, "minutes": minutes, "age": age, "value": value,
                        "rights_team": rights.get(pid)})

    plans_by_team = save.get("team_plans") or {}
    blocked = cap_ledger.trade_blocked_player_ids(save, today) | recently_traded_player_ids(save, today)
    rows = []
    teams = [t for t in active.get("teams", []) if t["id"] not in humans]
    considered = 0
    for team in teams:
        tid = team["id"]
        row_office = office(active, tid)
        if _hash(seed, year, tid, "summer-plan") >= plan_chance(row_office):
            continue
        payroll = cap_ledger.team_payroll(active, save, tid, season, today=july)
        if payroll.get("hard_cap") or payroll["used_room"] or payroll["used"]:
            continue
        phase = team_phase(active, save, tid)
        roster = sorted((pid for pid, p in players.items() if p.get("team_id") == tid), key=lambda pid: -on_court(pid))
        fifth = on_court(roster[4]) if len(roster) >= 5 else 0.0
        core = set((plans_by_team.get(tid) or {}).get("core_ids") or [])
        salaries = {row["player_id"]: float(row["salary"]) for row in payroll["players"]}
        dumpable = []
        for pid in roster:
            player = players[pid]
            salary = salaries.get(pid, 0.0)
            if (pid in core or pid in blocked or goat_exception_player(player) or salary < DUMP_MIN_SALARY
                    or display_minutes_projection(player) >= DUMP_MAX_MINUTES):
                continue
            dumpable.append((on_court(pid) + display_minutes_projection(player) * 0.35, salary, pid))
        dumpable.sort()
        for target in targets:
            player = target["player"]
            if target["rights_team"] == tid:
                continue   # his own team keeps him with Bird rights
            if phase in {"rebuilding", "exiting"} and target["age"] > YOUNG_AGE:
                continue
            upgrade = target["value"] - fifth
            if upgrade <= 0:
                continue
            considered += 1
            need = target["ask"] * 1e6
            try:
                fit = signing_fit_score(active, tid, player, values.get(player["id"]) or fallback_asset_valuation(player))
            except (StopIteration, KeyError, TypeError, ValueError):
                fit = 50.0
            keep = {h["player_id"] for h in payroll["holds"]
                    if display_minutes_projection(players.get(h["player_id"], {})) >= KEEP_HOLD_MINUTES
                    and on_court(h["player_id"]) > target["value"] - KEEP_HOLD_VALUE_GAP}
            drop = {h["player_id"] for h in payroll["holds"]
                    if h["player_id"] not in keep and h["kind"].endswith("_bird") and not h.get("restricted")}
            room_now = float(payroll["cap_room"])
            plan = {"team_id": tid, "abbrev": team.get("abbrev"), "target_id": player["id"],
                    "target_name": player.get("name"), "ask_millions": round(target["ask"], 1),
                    "target_value": round(target["value"], 1), "upgrade": round(upgrade, 1), "fit": round(fit, 1),
                    "phase": phase, "room_before_millions": _m(room_now), "renounce_ids": [], "dump_ids": [],
                    "rights_team_id": target["rights_team"], "status": "planned"}
            if room_now >= need:
                plan["kind"] = "room"
            elif _room_after(payroll, drop, [], season) >= need:
                plan.update(kind="renounce", renounce_ids=sorted(drop))
            else:
                choice = _dump_choice([d for d in dumpable if d[2] != player["id"]], payroll, drop, need, season)
                if choice:
                    plan.update(kind="clear", renounce_ids=sorted(drop), dump_ids=[d[2] for d in choice],
                                dump_millions=_m(sum(d[1] for d in choice)))
                elif target["rights_team"] and target["rights_team"] not in humans:
                    plan["kind"] = "sign_and_trade"
                else:
                    if log is not None:
                        log.append({"team": team.get("abbrev"), "target": player.get("name"),
                                    "why": f"room out of reach (best {_m(_room_after(payroll, drop, [], season))}M)"})
                    continue
            # The owner's tax plan judges the payroll the path leaves: a team that clears room signs him under the
            # cap, so only the sign-and-trade (over the cap) can run into the tax.
            removed = sum(salaries.get(pid, 0.0) for pid in plan["dump_ids"])
            check = payroll_check(active, save, tid, season, add_salary=need, remove_salary=removed,
                                  roster_delta=1 - len(plan["dump_ids"]), minutes=target["minutes"],
                                  kind="free_agency", age=target["age"])
            if not check["ok"]:
                if log is not None:
                    log.append({"team": team.get("abbrev"), "target": player.get("name"),
                                "why": f"owner says no ({check.get('reason')}) on the {plan['kind']} path"})
                continue
            plan["allow_first"] = bool(phase in {"peak", "entering"} and target["value"] >= STAR_FIRST_VALUE)
            plan["score"] = round(fit + upgrade * 1.5 - (6.0 if plan["kind"] == "clear" else 0.0), 2)
            if plan["kind"] != "room" and plan["score"] < MIN_SCORE:
                if log is not None:
                    log.append({"team": team.get("abbrev"), "target": player.get("name"),
                                "why": f"not worth a {plan['kind']} (score {plan['score']})"})
                continue
            rows.append(plan)
            if log is not None:
                log.append({"team": team.get("abbrev"), "target": player.get("name"), "why": f"possible: {plan['kind']}",
                            "score": plan["score"]})
    rows.sort(key=lambda p: (-p["score"], p["team_id"], p["target_id"]))
    chosen: list[dict[str, Any]] = []
    teams_used: set[str] = set()
    targets_used: set[str] = set()
    clearing = 0
    for plan in rows:
        if len(chosen) >= MAX_PLANS:
            break
        if plan["team_id"] in teams_used or plan["target_id"] in targets_used:
            continue
        if plan["kind"] == "clear":
            if clearing >= MAX_CLEARING:
                continue
            clearing += 1
        chosen.append(plan)
        teams_used.add(plan["team_id"])
        targets_used.add(plan["target_id"])
    return {"plans": chosen, "considered": considered}


# ---------------------------------------------------------------------------------------------------------------------
# Carrying them out

def carry_out(canonical: dict[str, Any], save: dict[str, Any], plan: dict[str, Any],
              all_plans: list[dict[str, Any]], *, shared: dict[str, Any] | None = None) -> dict[str, Any]:
    """Clear the room a plan needs: salary dumps first (a failed dump renounces nothing), then the renounces."""
    from . import cap_ledger
    from .save import add_news, canonical_with_save
    season = cap_ledger.cap_year(save)
    today = str((save.get("state") or {}).get("current_date") or "")
    plan["trades"] = []
    if plan["kind"] == "clear":
        planners = {p["team_id"] for p in all_plans}
        for pid in list(plan["dump_ids"]):
            trade = salary_dump(canonical, save, plan, pid, planners, shared=shared)
            if not trade:
                break
            plan["trades"].append(trade)
        if len(plan["trades"]) < len(plan["dump_ids"]):
            # Room is out of reach after all: a sign-and-trade if his old team can make one, else the plan lapses
            # (any dump already made stays made: the team has that room for the market).
            plan["kind"] = "sign_and_trade" if plan.get("rights_team_id") else "failed"
            plan["renounce_ids"] = []
    renounced = []
    for pid in plan.get("renounce_ids") or []:
        if cap_ledger.renounce(save, plan["team_id"], pid, season=season, by="ai"):
            renounced.append(pid)
    plan["renounced"] = renounced
    active = canonical_with_save(canonical, save)
    july = f"{int(season[:4])}-07-01"
    plan["room_after_millions"] = _m(cap_ledger.team_payroll(active, save, plan["team_id"], season, today=july)["cap_room"])
    plan["status"] = "failed" if plan["kind"] == "failed" else "live"
    if plan["kind"] in {"renounce", "clear"} and plan["status"] == "live":
        add_news(save, "free_agency",
                 f"{plan['abbrev']} cleared cap room (about ${plan['room_after_millions']:.1f}M) ahead of free agency, "
                 f"with {plan['target_name']} its reported target.", date_value=today)
    return plan


def _second_round_picks(active: dict[str, Any], team_id: str, count: int) -> list[str]:
    from .transactions import tradeable_picks_for_team
    picks = [p for p in tradeable_picks_for_team(active, team_id)
             if int(p.get("round") or 0) == 2 and not p.get("protections")]
    return [p["id"] for p in picks[:count]]


def _first_round_pick(active: dict[str, Any], team_id: str) -> str | None:
    from .transactions import tradeable_picks_for_team
    picks = [p for p in tradeable_picks_for_team(active, team_id)
             if int(p.get("round") or 0) == 1 and p.get("original_team_id") == team_id and not p.get("protections")]
    return picks[-1]["id"] if picks else None


def salary_dump(canonical: dict[str, Any], save: dict[str, Any], plan: dict[str, Any], player_id: str,
                planners: set[str], *, shared: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Send one bench contract (with picks if needed) to a computer team that ends under the tax line and whose trade
    logic accepts; the planning team's consent is the plan. Applies the trade; returns its record or None."""
    from . import cap_ledger
    from .play import candidate_from_evaluation, free_agency_trade_reasons
    from .save import canonical_with_save, human_controlled_team_ids
    from .transactions import apply_trade_to_state, evaluate_trade, with_transaction_context
    season = cap_ledger.cap_year(save)
    today = str((save.get("state") or {}).get("current_date") or "")
    shared = shared if shared is not None else {}
    if "active" not in shared:
        shared["active"] = with_transaction_context(canonical_with_save(canonical, save))
    active = shared["active"]
    team = next(t for t in active["teams"] if t["id"] == plan["team_id"])
    player = next((p for p in active["players"] if p["id"] == player_id and p.get("team_id") == team["id"]), None)
    if player is None:
        return None
    salary = next((float(r["salary"]) for r in cap_ledger.team_payroll(active, save, team["id"], season)["players"]
                   if r["player_id"] == player_id), 0.0)
    humans = human_controlled_team_ids(save)
    options = []
    for other in active["teams"]:
        oid = other["id"]
        if oid == team["id"] or oid in humans or oid in planners:
            continue
        payroll = cap_ledger.team_payroll(active, save, oid, season)
        if payroll.get("hard_cap") or payroll["roster_count"] >= 20:
            continue
        if payroll["room_under_tax"] >= salary + RECIPIENT_TAX_MARGIN:
            options.append((-payroll["room_under_tax"], other.get("abbrev") or oid, other))
    options.sort(key=lambda row: (row[0], row[1]))
    seconds = _second_round_picks(active, team["id"], 2)
    ladder: list[list[str]] = [[], seconds[:1], seconds[:2]]
    if plan.get("allow_first"):
        first = _first_round_pick(active, team["id"])
        if first:
            ladder.append([first])
    ladder = [rung for i, rung in enumerate(ladder) if i == 0 or (rung and rung != ladder[i - 1])]
    for _, _, other in options[:RECIPIENTS_TRIED]:
        for picks in ladder:
            assets = [{"kind": "player", "id": player_id}] + [{"kind": "pick", "id": pid} for pid in picks]
            try:
                report = evaluate_trade(active, team["abbrev"], other["abbrev"], assets, [], seed=1, date=today,
                                        context_ready=True)
            except ValueError:
                break
            if (report.get("legality") or {}).get("status") != "legal":
                break
            receiver_ok = any(e.get("perspective_team_id") == other["id"] and e.get("accepted")
                              for e in report.get("evaluations", []))
            if not receiver_ok:
                continue
            candidate = candidate_from_evaluation(active, report)
            candidate["accepted_by_all"] = True     # the planning team's consent is its summer plan
            candidate["free_agency_context"] = {"kind": "summer_plan_room", "team_id": team["id"],
                                                "target_id": plan["target_id"]}
            pick_words = ""
            if picks:
                pick_words = (" and a first-round pick" if picks[0] not in seconds
                              else " and two second-round picks" if len(picks) == 2 else " and a second-round pick")
            candidate["trade_reasons"] = {
                "text": (f"{team['abbrev']} cleared ${salary / 1e6:.1f}M of salary{pick_words} to open cap room for "
                         f"{plan['target_name']} in free agency; {other['abbrev']} had room under the tax to take it."),
                "target_key": "summer_plan_room"}
            candidate = free_agency_trade_reasons(active, candidate)
            proposal_id = (candidate.get("proposal") or {}).get("id")
            if not proposal_id:
                continue
            save.setdefault("pending_trade_proposals", []).append(candidate)
            result = apply_trade_to_state(save, proposal_id, date=today, canonical=canonical)
            if result.get("status") != "applied":
                save["pending_trade_proposals"] = [c for c in save["pending_trade_proposals"] if c is not candidate]
                continue
            shared.pop("active", None)   # the league changed: the next dump rebuilds it
            for log in save.get("transaction_logs", []):
                if log.get("proposal_id") == proposal_id:
                    log["free_agency_context"] = dict(candidate["free_agency_context"])
            return {"proposal_id": proposal_id, "player_id": player_id, "player_name": player.get("name"),
                    "salary_millions": _m(salary), "to_team_id": other["id"], "to_abbrev": other["abbrev"],
                    "picks": picks}
    return None


# ---------------------------------------------------------------------------------------------------------------------
# During the market

def _market_day(save: dict[str, Any]) -> int:
    state = save.get("free_agency_state") or {}
    return int(state.get("day") or 1)


def live_plans(save: dict[str, Any]) -> list[dict[str, Any]]:
    """This summer's plans whose target is still on the market, through market day GUARD_DAYS."""
    if not ENABLED:
        return []
    record = summer_record(save)
    if not record or _market_day(save) > GUARD_DAYS:
        return []
    pool = set(save.get("free_agent_player_ids") or [])
    accepted = {o.get("player_id") for o in save.get("free_agent_offers", []) or [] if o.get("status") == "accepted"}
    return [p for p in record.get("plans") or [] if p.get("status") == "live"
            and p["target_id"] in pool and p["target_id"] not in accepted]


def guarded_planners(save: dict[str, Any]) -> dict[str, str]:
    """team id -> target id, for planners holding room for a target still on the market."""
    return {p["team_id"]: p["target_id"] for p in live_plans(save) if p.get("kind") in ROOM_KINDS}


def order_suitors(save: dict[str, Any], player: dict[str, Any], scored: list[tuple[float, dict[str, Any]]]
                  ) -> list[tuple[float, dict[str, Any]]]:
    """play.ai_free_agency_suitors: a planner bids on its target first; a planner holding room for a target does not
    bid on other teams' free agents."""
    plans = live_plans(save)
    if not plans:
        return scored
    pid = player.get("id")
    planner_for = {p["team_id"] for p in plans if p["target_id"] == pid}
    guarded = guarded_planners(save)
    own = {str(r.get("team_id")) for r in save.get("re_signing_rights", []) or [] if r.get("player_id") == pid}
    out = []
    for score, team in scored:
        if team["id"] in planner_for:
            out.append((score + SUITOR_BONUS, team))
        elif team["id"] in guarded and team["id"] not in own:
            continue
        else:
            out.append((score, team))
    return out


def sign_and_trade_planner(save: dict[str, Any], player_id: str) -> str | None:
    """The team planning a sign-and-trade for this free agent this summer, if any."""
    if not ENABLED:
        return None
    record = summer_record(save)
    for plan in (record or {}).get("plans") or []:
        if plan.get("target_id") == player_id and plan.get("kind") == "sign_and_trade" and plan.get("status") == "live":
            return plan["team_id"]
    return None
