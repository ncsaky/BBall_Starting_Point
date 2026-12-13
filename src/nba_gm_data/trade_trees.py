"""Trace what a front office did with the pieces of a trade. No league rebuild or sim.

Each receipt can feed at most one later deal for that team. A deal can have
several parents. Keep the actual packages intact, so the viewer can show
outside contributions and never allocate a return to a player by himself.
"""
from __future__ import annotations

import hashlib
import json
import re
from collections import defaultdict
from pathlib import Path

from .history_store import load_history_records


def _key(value):
    return hashlib.sha256(value.encode()).hexdigest()[:16]


def _abbr(team):
    return (team or "").removeprefix("team_").upper()


def _pick_parts(key):
    match = re.search(r"(?:pick_|future-)([a-z]{3})-(\d{4})-([12])", key)
    return match.groups() if match else ("", "", "")


def _pick_name(key, asset):
    team, year, rnd = _pick_parts(key)
    team = _abbr(asset.get("original_team_id") or team)
    year = asset.get("season") or year
    rnd = str(asset.get("round") or rnd)
    label = {"1": "1st", "2": "2nd"}.get(rnd, "pick")
    if asset.get("kind") == "pick_swap":
        pool = (asset.get("pick_presentation") or {}).get("asset_team_abbrevs", [])
        return f"{year} {label} swap" + (f" · {'/'.join(pool)}" if pool else "")
    return f"{year} {team} {label}".strip()


def _edges(log):
    packages = log["assets"]
    if packages.get("format") == "multi_team_v1":
        for edge in packages["transfers"]:
            yield edge["from_team_id"], edge["to_team_id"], edge["assets"]
    elif len(log["teams"]) == 2:
        a, b = log["teams"]
        yield a, b, packages.get("from_assets", [])
        yield b, a, packages.get("to_assets", [])


def _description(asset, players):
    key, kind = asset["id"], asset["kind"]
    if kind == "player":
        player = players.get(key, {})
        return dict(kind=kind, name=player.get("name") or asset.get("label") or "Player",
                    face=player.get("headshot_url"), position=player.get("position"),
                    signed=bool(asset.get("sign_and_trade")))
    return dict(kind=kind, name=_pick_name(key, asset), terms=asset.get("label") or "")


def _grades(card, team):
    # These are the game's own direct grades, never a grade of the whole tree.
    original = card.get("at_trade", {}).get(team, {})
    grades = [dict(label="Trade day", grade=original["grade"])] if original else []
    for review in card.get("regrades", []):
        row = review.get("grades", {}).get(team)
        if row:
            grades.append(dict(label=review["season"], grade=row["grade"], wins=row.get("wins")))
    return grades


def _transactions(path, save):
    records = load_history_records(path, save, "transaction_logs")
    # Hot rows supersede archived copies. Sort by date, retaining append order
    # within the same day for rows still in the manifest.
    by_id = {row["id"]: row for row in [*records, *save.get("transaction_logs", [])]}
    return sorted((row for row in by_id.values()
                   if row.get("status", "applied") in {"applied", "applied_to_save_ledger"}),
                  key=lambda row: row["date"])


class _Ledger:
    def __init__(self, save, players, logs):
        self.save = save
        self.players = players
        self.slots = {}
        self.drafted = {}
        self.draft_days = {}
        self.exits = defaultdict(list)
        self.terms = {}
        self.protections = {}
        self.ranked = {}
        self.swapped = {}
        self.awards = defaultdict(list)
        self.lotteries = {str(year): event.get("date") for year, event in save.get("draft_lottery_events", {}).items()}
        for term in save.get("pick_obligations", []):
            self.terms[term["id"]] = term
            if term["type"] == "protected_pick":
                self.protections[term["primary_pick_id"]] = term
            if term.get("status") == "resolved_ranked_allocation":
                for before, after in zip(term["allocation_slot_pick_ids"], term["resolved_ranked_pick_ids"]):
                    self.ranked[before] = (after, term["resolved_date"])
            if term.get("status") == "resolved_swap_exercised":
                a, b = term.get("resolved_output_pick_id"), term.get("resolved_remainder_pick_id")
                if a and b:
                    self.swapped[a] = self.swapped[b] = term
        for year, order in save.get("draft_orders", {}).items():
            for slot in order.get("draft_order", []):
                self.slots[slot.get("pick_id") or slot.get("id")] = (year, slot["overall_pick"])
        for rookie in save.get("incoming_rookies", []):
            if rookie.get("player_id"):
                self.drafted[str(rookie["draft_year"]), rookie["overall_pick"]] = rookie
        for award in save.get("league_awards", []):
            self.awards[award.get("team_id"), award.get("player_id")].append(award)
        for row in logs:
            kind, assets, teams = row["transaction_type"], row.get("assets") or {}, row["teams"]
            if kind == "draft_selection":
                self.draft_days[str(assets.get("draft_year"))] = row["date"]
            elif kind == "trade":
                for sender, receiver, package in _edges(row):
                    for item in package:
                        self.exits[item["id"]].append((row, sender, receiver))
            elif assets.get("player_id") and teams:
                self.exits[assets["player_id"]].append((row, teams[0], None))

    def _next_move(self, result, team, key, start, origin):
        for row, sender, receiver in self.exits[key]:
            if row["date"] < start or row is origin:
                continue
            kind = row["transaction_type"]
            if receiver and sender == team:
                result.update(next=_key(row["id"]), moved=row["date"], to=_abbr(receiver),
                              used=_key(key), status="Traded")
                return True
            if receiver and receiver == team and row["date"] > start:
                result.update(status="Left and returned")
                return True
            if kind == "waiver_claim" and sender == team:
                result.update(status="Claimed", to=_abbr(row["teams"][-1]), moved=row["date"])
                return True
            if kind in ("roster_cut", "buyout_agreement") and sender == team:
                result.update(status="Waived" if kind == "roster_cut" else "Bought out", moved=row["date"])
                return True
            if kind in ("free_agent_signing", "ai_free_agent_signing", "camp_signing",
                        "two_way_signing", "auto_depth_signing", "qualifying_offer_accepted",
                        "ai_re_signing") and sender != team:
                result.update(status="Signed", to=_abbr(sender), moved=row["date"])
                return True
        return False

    def _player(self, result, team, key, start, log, card):
        player = self.players.get(key, {})
        now = self.save.get("roster_overrides", {}).get(key, player.get("team_id"))
        if key in self.save.get("retired_player_ids", []):
            result["now"] = "Retired"
        elif key in self.save.get("league_exit_player_ids", []):
            result["now"] = "Out of league"
        elif key in self.save.get("free_agent_player_ids", []) or not now:
            result["now"] = "Free agent"
        else:
            result["now"] = _abbr(now)
        if not self._next_move(result, team, key, start, log):
            result["status"] = "On roster" if result["now"] == _abbr(team) else result["now"]
        totals = card.get("sides", {}).get(team, {}).get("by_player", {}).get(key)
        if totals and card.get("regrades"):
            result["production"] = dict(games=totals["games"], wins=totals["wins"],
                                        through=card["regrades"][-1]["season"])
        # Only include honors for a season this stint overlapped, for this team.
        result["honors"] = []
        for award in self.awards[team, key]:
            year = int(award["season"][:4])
            if start < f"{year+1}-06" and result.get("moved", "9999") >= f"{year}-10":
                result["honors"].append(award["label"])

    def trace(self, item, team, log, card):
        key, start = item["id"], log["date"]
        result = _description(item, self.players)
        if item["kind"] == "player":
            self._player(result, team, key, start, log, card)
            return result
        if self._next_move(result, team, key, start, log):
            return result
        if item["kind"] == "pick_swap":
            term = self.terms.get(key, {})
            status = term.get("status")
            holder = term.get("current_rights_holder_team_id") or term.get("receiver_team_id")
            if holder != team:
                return dict(result, status="Rights moved" if holder else "Unconfirmed")
            if status in ("active", "pending_resolution"):
                return dict(result, status="Swap right")
            if status != "resolved_swap_exercised" or not term.get("resolved_output_pick_id"):
                return dict(result, status="Unused" if status == "resolved_swap_not_exercised" else "Not exercised")
            key = term["resolved_output_pick_id"]
            result["fromSlot"] = self.slots.get(term.get("resolved_remainder_pick_id"), (None, None))[1]
            start = term["resolved_date"]
            if self._next_move(result, team, key, start, log):
                return result
        elif key in self.ranked and start < self.ranked[key][1]:
            key, start = self.ranked[key]
            result["allocation"] = _pick_name(key, {})
            if self._next_move(result, team, key, start, log):
                return result
        elif key in self.swapped and start < self.swapped[key]["resolved_date"]:
            # Do not credit both an original pick and a separately acquired swap with the same player.
            return dict(result, status="Used in swap")
        protection = self.protections.get(key, {})
        # On draft night the original club can sell a pick it kept through protection.
        # Only a pre-lottery buyer got the fallback.
        lottery = self.lotteries.get(str(protection.get("season")))
        if (protection.get("status") == "resolved_protected_fallback_conveyed"
                and team != protection.get("sender_team_id") and (not lottery or start < lottery)):
            fallback = next(filter(None, protection.get("fallback_pick_ids", [])), None)
            if not fallback:
                return dict(result, status="Protected")
            key = fallback
            result["fallback"] = _pick_name(key, {})
            if self._next_move(result, team, key, start, log):
                return result
        slot = self.slots.get(key)
        rookie = self.drafted.get(slot)
        if rookie and rookie["team_id"] == team:
            year, number = slot
            pid = rookie["player_id"]
            day = self.draft_days.get(year) or self.lotteries.get(year) or start
            result.update(draft=dict(name=rookie["name"], number=number, year=year, date=self.draft_days.get(year),
                                     face=self.players.get(pid, {}).get("headshot_url")))
            self._player(result, team, pid, day, log, card)
        else:
            owner = self.save.get("draft_pick_overrides", {}).get(key)
            if owner == team and not rookie:
                result.update(status="Pick held", slot=slot[1] if slot else None)
            else:
                result["status"] = "Drafted elsewhere" if rookie else "Unconfirmed"
        return result


def build_forest(save, universe, logs):
    players = {p["id"]: p for p in [*universe["players"], *save.get("generated_players", [])]}
    teams = {t["abbrev"]: t["name"] for t in universe["teams"]}
    ledger = _Ledger(save, players, logs)
    cards = save.get("trade_report_cards", {}).get("trades", {})
    deals = {}
    for log in logs:
        if log["transaction_type"] != "trade":
            continue
        card = cards.get(log["id"], {})
        sides = {_abbr(t): dict(sent=[], got=[], grades=_grades(card, t)) for t in log["teams"]}
        if not sides.keys() <= teams.keys() or len(sides) < 2:
            raise ValueError("Unknown trade participants")
        for sender, receiver, package in _edges(log):
            for item in package:
                sent = _description(item, players)
                sides[_abbr(sender)]["sent"].append(dict(sent, key=_key(item["id"]), to=_abbr(receiver)))
                received = ledger.trace(item, receiver, log, card)
                sides[_abbr(receiver)]["got"].append(dict(received, via=_abbr(sender)))
        deals[_key(log["id"])] = dict(date=log["date"], sides=sides)
    return dict(date=save["state"]["current_date"], team=save["meta"]["user_team_abbrev"],
                teams=teams, deals=deals)


def read_forest(path: Path, universe):
    save = json.loads(path.read_bytes())
    return build_forest(save, universe, _transactions(path, save))
