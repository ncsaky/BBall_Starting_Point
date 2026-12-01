#!/usr/bin/env python3
"""OWNER-PROOF: can a save change hands? (step 1 of docs/agents/tasks/owner-job-reputation-design.md)

A proof script, no screens and no gameplay change. It plays a fresh save the way the hands-off runners do
(scripts/s2_multiseason.py, scripts/overnight_market_health.select_action) and:

  1. Plays the user's team (--team) to mid-season with a typed minutes plan, like a real user would leave it.
  2. Hands that team to the AI: the user is "out of work". The game has no such state yet, so this script adds it
     the least invasive way the design names: one switch that takes the team out of the set the game asks
     (save.human_controlled_team_ids), while the save still points at the old team. With --cleanup (default) it also
     clears what the design says the hand-over must clear (typed minutes, starting five, locked players, trade wants,
     the trade block, and anything waiting in the user's queues).
  3. Plays on, out of work: a month, the trade deadline, the rest of the season and the playoffs.
  4. When the playoffs are over (before the offseason opens, so the new team's options are still undecided), points
     the save at a different team (--new-team, or "auto": the team with the most undecided team options) and checks
     its screens: options, staff window, draft board, draft room, extension room, roster and minutes.
  5. Checks the screens again on the day the offseason opens, then plays the new team hands-off through the draft,
     free agency, camp and into next season (--end-date, default mid-November).

Throughout, it records what the old team does (trades, signings, extensions, cuts, draft picks, option decisions,
minutes and starting five) against the average of the AI teams, and anything left waiting in the user's queues for it.
A side check on a copy of the mid-season save tries a "true no team" save (no user team at all) and lists what breaks.

  PYTHONPATH=src .venv/bin/python scripts/probe_team_handover.py --engine stage2 --out output/owner-proof/stage2
  PYTHONPATH=src .venv/bin/python scripts/probe_team_handover.py --engine stage2 --smoke --out output/owner-proof/smoke

Outputs in --out: results.json (everything), summary.md (plain-language findings), saves/ (the live save).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import traceback
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "src"))

# Nine-man plan the user typed in before being fired (starters first; totals 240), as in s2_multiseason.py.
USER_PLAN = (36, 34, 32, 30, 28, 24, 22, 18, 16)
PRE_RELEASE_MARK = "_proof_handover"   # top-level save key holding this probe's out-of-work switch

# Save keys that hold things only a human user answers. A record counts for a team when it mentions the team.
USER_QUEUE_KEYS = ("pending_roster_cutdowns", "pending_roster_minimum", "staff_retention_windows", "user_trade_offers",
                   "pending_trade_proposals", "pending_contract_negotiations", "pending_staff_negotiations",
                   "pending_press_events", "pending_draft_selections", "pending_offseason_review", "pending_contracts",
                   "inbox_items")
WAITING = {None, "", "pending", "open", "required", "pending_user_decision", "active", "unread", "waiting", "proposed",
           "offered", "new", "awaiting_user", "in_progress"}


# ------------------------------------------------------------------------------------------------ the switch ----

def install_out_of_work_switch() -> Callable[[], None]:
    """Make save.human_controlled_team_ids leave out any team listed in save[PRE_RELEASE_MARK]["released_team_ids"].
    This stands in for the "out of work" status the design proposes; it changes nothing for a save without the mark.
    Returns a sweep function that re-points modules that imported the function by name (call it before each action)."""
    from nba_gm_data import save as save_module
    original = save_module.human_controlled_team_ids
    if getattr(original, "_proof_patched", False):
        return lambda: None

    def human_controlled_team_ids(save: dict[str, Any]) -> set[str]:
        teams = original(save)
        released = set(((save or {}).get(PRE_RELEASE_MARK) or {}).get("released_team_ids") or [])
        return teams - released

    human_controlled_team_ids._proof_patched = True  # type: ignore[attr-defined]
    save_module.human_controlled_team_ids = human_controlled_team_ids

    def sweep() -> None:
        for name, module in list(sys.modules.items()):
            if name.startswith("nba_gm_data") and getattr(module, "human_controlled_team_ids", None) is original:
                setattr(module, "human_controlled_team_ids", human_controlled_team_ids)

    sweep()
    return sweep


def references(record: Any, team_id: str) -> bool:
    return team_id in json.dumps(record, default=str)


def records_of(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, list):
        out = []
        for item in value:
            out.extend(records_of(item) if isinstance(item, list) else [item] if isinstance(item, dict) else [])
        return out
    if isinstance(value, dict):
        if any(k in value for k in ("team_id", "status", "id", "player_id")):
            return [value]
        out = []
        for item in value.values():
            out.extend(records_of(item))
        return out
    return []


def queue_scan(save: dict[str, Any], team_id: str, *, user_only: bool = False) -> dict[str, dict[str, int]]:
    """Records in the user's queues that mention ``team_id``, counted by status. With user_only, keys whose every
    record is for the user anyway (user_trade_offers, press events, inbox) are counted whatever team they mention."""
    found: dict[str, dict[str, int]] = {}
    for key in USER_QUEUE_KEYS:
        rows = records_of(save.get(key))
        if not user_only or key not in {"user_trade_offers", "pending_press_events", "inbox_items", "pending_offseason_review"}:
            rows = [r for r in rows if references(r, team_id)]
        if rows:
            found[key] = dict(Counter(str(r.get("status")) for r in rows))
    offers = [r for r in records_of(save.get("free_agent_offers")) if r.get("team_id") == team_id and r.get("source") == "user"]
    if offers:
        found["free_agent_offers (user)"] = dict(Counter(str(r.get("status")) for r in offers))
    decisions = save.get("offseason_decisions") or {}
    for key in ("options", "qualifying_offers"):
        rows = [r for r in records_of(decisions.get(key)) if r.get("team_id") == team_id and r.get("status") == "pending"]
        if rows:
            found[f"offseason_decisions.{key} (pending)"] = dict(Counter(str(r.get("decided_by")) for r in rows))
    return found


def waiting_count(scan: dict[str, dict[str, int]]) -> int:
    total = 0
    for key, statuses in scan.items():
        for status, count in statuses.items():
            if key.startswith("offseason_decisions") or key.startswith("free_agent_offers") or status in {str(s) for s in WAITING}:
                total += count
    return total


def team_settings(save: dict[str, Any], team_id: str) -> dict[str, Any]:
    """The human settings the design says a hand-over must clear, as they stand for one team."""
    return {
        "typed_minutes": len((save.get("rotation_overrides") or {}).get(team_id) or {}),
        "locked_players": len((save.get("rotation_locked_player_ids") or {}).get(team_id) or []),
        "starting_five": list((save.get("starting_lineups") or {}).get(team_id) or []),
        "trade_wants": bool((save.get("team_trade_wants") or {}).get(team_id)),
        "trade_block": bool((save.get("team_trade_blocks") or {}).get(team_id)),
    }


def release_team(save: dict[str, Any], team_id: str, *, cleanup: bool) -> dict[str, Any]:
    """Hand ``team_id`` to the AI (the user is out of work). Returns what was cleared."""
    save[PRE_RELEASE_MARK] = {"released_team_ids": [team_id], "since": save["state"]["current_date"]}
    cleared: dict[str, Any] = {"before": team_settings(save, team_id), "queues_before": queue_scan(save, team_id, user_only=True)}
    if not cleanup:
        return cleared
    for key in ("rotation_overrides", "rotation_locked_player_ids", "starting_lineups", "team_trade_wants", "team_trade_blocks"):
        if team_id in (save.get(key) or {}):
            save[key].pop(team_id, None)
    removed: Counter[str] = Counter()
    for key in USER_QUEUE_KEYS:
        value = save.get(key)
        user_only = key in {"user_trade_offers", "pending_press_events", "pending_offseason_review"}
        if isinstance(value, list):
            keep = [r for r in value if not (user_only or references(r, team_id))]
            removed[key] += len(value) - len(keep)
            save[key] = keep
        elif isinstance(value, dict):
            if value.get("team_id") == team_id or (user_only and value):
                removed[key] += 1
                save[key] = {} if key != "pending_roster_minimum" else None
            else:
                for sub, rec in list(value.items()):
                    if isinstance(rec, dict) and (user_only or references(rec, team_id)) and rec.get("status") in WAITING:
                        value.pop(sub)
                        removed[key] += 1
    offers = save.get("free_agent_offers")
    if isinstance(offers, list):
        keep = [r for r in offers if not (r.get("team_id") == team_id and r.get("source") == "user" and r.get("status") in WAITING)]
        removed["free_agent_offers (user)"] += len(offers) - len(keep)
        save["free_agent_offers"] = keep
    cleared["removed"] = {k: v for k, v in removed.items() if v}
    return cleared


def take_over_team(save: dict[str, Any], team: dict[str, Any]) -> None:
    """Point the save at another team, as multiplayer does between actions (meta user team), and end the out-of-work
    switch."""
    save.setdefault("meta", {})["user_team_id"] = team["id"]
    save["meta"]["user_team_abbrev"] = team["abbrev"]
    save.pop(PRE_RELEASE_MARK, None)


# ----------------------------------------------------------------------------------------------- the probe ----

class Probe:
    def __init__(self, args: argparse.Namespace) -> None:
        os.environ["NBA_GM_SAVE_ENGINE"] = args.engine
        os.environ.setdefault("NBA_GM_HEADLESS", "1")
        import ten_season_soak as soak
        from nba_gm_data import save as save_module

        save_module.lottery_seed = lambda seed=None: int(seed) if seed is not None else 20270622
        soak.markdown_report = lambda payload: "(see owner-proof summary.md)\n"
        self.args = args
        self.out = Path(args.out).resolve()
        self.out.mkdir(parents=True, exist_ok=True)
        self.soak = soak
        self.sweep = install_out_of_work_switch()
        self.runner = soak.SoakRunner(argparse.Namespace(root=str(ROOT), output_dir=str(self.out), seed=args.seed,
                                                         team=args.team, save_name=f"owner_proof_{args.engine}",
                                                         checkpoint_days=31, resume=False, seasons=1))
        original_action = self.runner.action

        def action(name: str, **payload: Any) -> dict[str, Any]:
            self.sweep()
            return original_action(name, **payload)

        self.runner.action = action  # type: ignore[method-assign]
        self.started = time.monotonic()
        self.results: dict[str, Any] = {"engine": args.engine, "seed": args.seed, "team": args.team,
                                        "cleanup": not args.no_cleanup, "steps": [], "stuck": [], "queue_sightings": [],
                                        "crash": None}
        self.transactions: dict[str, dict[str, Any]] = {}
        self.games: list[dict[str, Any]] = []
        self.watch: dict[str, Any] = {"old_team_id": None, "since": None, "lineups": [], "settings": []}
        self._install_game_hook()

    # -- plumbing --

    @property
    def save_path(self) -> str:
        return self.runner.payload["save_path"]

    def load(self) -> dict[str, Any]:
        return self.runner.load()

    def write(self, save: dict[str, Any]) -> None:
        from nba_gm_data.save import write_save
        from nba_gm_data.app_actions import invalidate_read_cache
        write_save(self.save_path, save)
        invalidate_read_cache(Path(self.save_path))

    def active(self, save: dict[str, Any]) -> dict[str, Any]:
        from nba_gm_data.save import canonical_with_save
        return canonical_with_save(self.runner.canonical, save)

    def team(self, save: dict[str, Any], query: str) -> dict[str, Any]:
        from nba_gm_data.save import resolve_team
        return resolve_team(self.active(save), query)

    def _install_game_hook(self) -> None:
        from nba_gm_data import save as save_module
        regular, playoff = save_module.record_game_result, save_module.record_playoff_game_result
        probe = self

        def keep(kind: str, result: dict[str, Any]) -> None:
            tid = probe.watch.get("old_team_id")
            if not tid or tid not in {result.get("home_team_id"), result.get("away_team_id")}:
                return
            lines = [l for l in result.get("player_lines") or [] if l.get("team_id") == tid
                     or l.get("team_abbrev") == probe.watch.get("old_abbrev")]
            probe.games.append({"kind": kind, "date": result.get("date") or result.get("game_date"),
                                "game_id": result.get("game_id"),
                                "after_handover": bool(probe.watch.get("since")),
                                "lines": [[l.get("player_id"), round(float(l.get("minutes") or 0), 1), bool(l.get("starter"))]
                                          for l in lines]})

        def record_game_result(save, canonical, game, result):
            keep("regular", {**result, "date": game.get("gameDate")})
            return regular(save, canonical, game, result)

        def record_playoff_game_result(save, game, result):
            keep("playoff", {**result, "date": game.get("gameDate") or game.get("date")})
            return playoff(save, game, result)

        save_module.record_game_result = record_game_result
        save_module.record_playoff_game_result = record_playoff_game_result

    def checkpoint(self) -> None:
        self.results["runtime_seconds"] = round(time.monotonic() - self.started, 1)
        self.results["games_old_team"] = self.games
        self.results["transactions"] = sorted(self.transactions.values(), key=lambda r: (r["date"], r["id"]))
        (self.out / "results.json").write_text(json.dumps(self.results, indent=1, default=str) + "\n")

    def observe(self, save: dict[str, Any]) -> None:
        for row in save.get("transaction_logs", []) or []:
            rid = str(row.get("id") or "")
            if rid and rid not in self.transactions:
                self.transactions[rid] = {"id": rid, "date": str(row.get("date") or "")[:10],
                                          "type": str(row.get("transaction_type") or "unknown"),
                                          "teams": list(row.get("teams") or []), "notes": str(row.get("notes") or "")[:160]}
        tid = self.watch.get("old_team_id")
        if tid and self.watch.get("since"):
            day = save["state"]["current_date"]
            settings = team_settings(save, tid)
            self.watch["settings"].append({"date": day, **{k: v for k, v in settings.items() if k != "starting_five"}})
            self.watch["lineups"].append({"date": day, "five": settings["starting_five"]})
            scan = queue_scan(save, tid, user_only=not self.results.get("new_team"))
            if scan:
                self.results["queue_sightings"].append({"date": day, "phase": save["state"]["phase"], "scan": scan,
                                                        "waiting": waiting_count(scan)})

    # -- driving --

    def drive(self, label: str, stop: Callable[[dict[str, Any]], bool], until: str, *, user_mode: bool) -> dict[str, Any]:
        """Advance with the maintained hands-off driver until ``stop(save)`` or the date ``until``. In user mode the
        user's staff windows and cutdowns are answered the hands-off way (as the soak does); out of work nothing is
        answered unless the sim stops on it, which is then recorded as a finding."""
        from overnight_market_health import marker, select_action
        print(f"== {label} (until {until})", flush=True)
        for _ in range(400):
            if user_mode:
                self.runner.resolve_user_staff_retention()
                self.runner.resolve_user_roster_cutdown()
            before = self.load()
            if stop(before) or before["state"]["current_date"] >= until:
                return before
            action, payload = select_action(before, until)
            payload = {**payload, "seed": self.args.seed}
            if "team" in payload:
                payload["team"] = before["meta"].get("user_team_abbrev") or self.args.team
            started = time.monotonic()
            result = self.runner.action(action, save_path=self.save_path, **payload)
            seconds = time.monotonic() - started
            after = self.load()
            self.results["steps"].append({"label": label, "phase": before["state"]["phase"], "action": action,
                                          "from": before["state"]["current_date"], "to": after["state"]["current_date"],
                                          "seconds": round(seconds, 1)})
            print(f"   {before['state']['phase']:15s} {action:22s} {before['state']['current_date']} -> "
                  f"{after['state']['current_date']} {seconds:6.1f}s", flush=True)
            if marker(before) == marker(after):
                blocker = {"label": label, "date": before["state"]["current_date"], "phase": before["state"]["phase"],
                           "action": action, "result": {k: result.get(k) for k in ("status", "reason", "message", "blocked")
                                                        if isinstance(result, dict) and k in result},
                           "user_queues": queue_scan(before, before["meta"]["user_team_id"], user_only=True)}
                self.results["stuck"].append(blocker)
                print(f"   STUCK: {blocker}", flush=True)
                if user_mode or len([s for s in self.results["stuck"] if s["date"] == blocker["date"]]) > 2:
                    raise RuntimeError(f"No progress at {blocker}")
                # Out of work: answer the user's queues the hands-off way so the run can go on, and note it.
                self.runner.resolve_user_staff_retention()
                self.runner.resolve_user_roster_cutdown()
                continue
            self.observe(after)
            self.checkpoint()
        raise RuntimeError(f"{label}: step limit")

    # -- checks --

    def screen_checks(self, label: str, new_abbrev: str, old_abbrev: str) -> dict[str, Any]:
        """Call the screens the user would open, without naming a team (the GUI asks the save which team is the
        user's), and record what team each answers for."""
        save = self.load()
        year = str(int(save["meta"]["season"][:4]) + 1)
        calls = [("dashboard_snapshot", {"leader_limit": 5, "prospect_limit": 5}), ("team_dashboard", {}),
                 ("offseason_checklist", {}), ("staff_retention_room", {}), ("staff_room", {}),
                 ("draft_board", {"year": year, "limit": 10}), ("draft_room", {"year": year}), ("extension_room", {}),
                 ("roster_cutdown", {}), ("user_trade_offers", {}), ("trade_market", {}),
                 ("set_rotation_minutes", {"minutes": {}, "locked_player_ids": []}),
                 ("set_rotation_minutes", {"team": old_abbrev, "minutes": {}, "locked_player_ids": []})]
        out: dict[str, Any] = {"date": save["state"]["current_date"], "phase": save["state"]["phase"], "screens": []}
        for name, payload in calls:
            row: dict[str, Any] = {"screen": name, "payload": payload}
            try:
                result = self.runner.action(name, save_path=self.save_path, **payload)
                text = json.dumps(result, default=str)
                row.update(ok=True, status=result.get("status") if isinstance(result, dict) else None,
                           reason=result.get("reason") if isinstance(result, dict) else None,
                           keys=sorted(result.keys())[:30] if isinstance(result, dict) else None,
                           mentions_new=text.count(new_abbrev), mentions_old=text.count(old_abbrev),
                           team_fields={k: result.get(k) for k in ("team", "team_abbrev", "team_id", "user_team",
                                                                   "user_team_abbrev", "user_team_id")
                                        if isinstance(result, dict) and isinstance(result.get(k), (str, int))})
                if name == "offseason_checklist" and isinstance(result, dict):
                    row["detail"] = summarize_checklist(result)
                if name == "staff_retention_room" and isinstance(result, dict):
                    window = result.get("window") or {}
                    row["detail"] = {"window_team": window.get("team_id"), "staff": (window.get("staff") or {}).get("name")
                                     if isinstance(window.get("staff"), dict) else window.get("staff_name")}
                if name == "draft_board" and isinstance(result, dict):
                    row["detail"] = {k: result.get(k) for k in ("team", "team_abbrev", "year", "picks", "own_picks")
                                     if k in result}
                if name == "draft_room" and isinstance(result, dict):
                    row["detail"] = {k: result.get(k) for k in ("team", "user_team", "user_team_abbrev", "stage",
                                                                "user_picks", "next_user_pick") if k in result}
            except Exception as exc:  # noqa: BLE001 - a broken screen is a finding
                row.update(ok=False, error=repr(exc)[:400])
            out["screens"].append(row)
        # What the save itself says about the new team's pending decisions.
        from nba_gm_data.offseason_decisions import user_pending_options
        try:
            pending = user_pending_options(self.runner.canonical, save)
            out["pending_options_for_user"] = [{"name": r.get("name"), "kind": r.get("kind"), "team": r.get("team_id"),
                                                "deadline": r.get("deadline")} for r in pending]
        except Exception as exc:  # noqa: BLE001
            out["pending_options_for_user"] = repr(exc)
        out["staff_windows_new_team"] = [{"slot": w.get("slot"), "status": w.get("status"), "team": w.get("team_id")}
                                         for w in records_of(save.get("staff_retention_windows"))
                                         if w.get("team_id") == self.results["new_team"]["id"]]
        self.results.setdefault("screen_checks", {})[label] = out
        self.checkpoint()
        return out

    def no_team_trap(self) -> dict[str, Any]:
        """On a copy of the mid-season save, remove the user team entirely and see what breaks."""
        from nba_gm_data.save import load_save, write_save
        from nba_gm_data.save_recovery import create_export, restore_export
        copy_path = Path(self.runner.save_dir) / f"owner_proof_{self.args.engine}_no_team.json"
        restore_export(copy_path, create_export(self.save_path), replace=True)
        save = load_save(copy_path)
        save["meta"]["user_team_id"] = None
        save["meta"]["user_team_abbrev"] = None
        write_save(copy_path, save)
        day = save["state"]["current_date"]
        next_day = (date.fromisoformat(day) + timedelta(days=1)).isoformat()
        calls = [("save_status", {}), ("dashboard_snapshot", {"leader_limit": 5, "prospect_limit": 5}),
                 ("team_dashboard", {}), ("standings", {}), ("trade_market", {}), ("user_trade_offers", {}),
                 ("roster_cutdown", {}), ("staff_room", {}), ("draft_board", {"limit": 5}),
                 ("advance_save", {"to_date": next_day, "seed": self.args.seed})]
        rows = []
        for name, payload in calls:
            row: dict[str, Any] = {"screen": name}
            try:
                self.sweep()
                result = self.runner.action(name, save_path=str(copy_path), **payload)
                text = json.dumps(result, default=str)
                row.update(ok=True, status=result.get("status") if isinstance(result, dict) else None,
                           shows_gsw=text.count('"GSW"') + text.count("Golden State"))
            except Exception as exc:  # noqa: BLE001
                row.update(ok=False, error=repr(exc)[:400])
            rows.append(row)
            print(f"   no-team {name}: {row}", flush=True)
        self.results["no_team_trap"] = rows
        self.checkpoint()
        return {"rows": rows}

    def pick_new_team(self, save: dict[str, Any], old_id: str) -> dict[str, Any]:
        if self.args.new_team != "auto":
            return self.team(save, self.args.new_team)
        from nba_gm_data.offseason_decisions import contract_option_rows
        active = self.active(save)
        next_season = f"{int(save['meta']['season'][:4]) + 1}-{str(int(save['meta']['season'][:4]) + 2)[-2:]}"
        counts: Counter[str] = Counter()
        for player in active.get("players", []):
            tid = player.get("team_id")
            if not tid or tid == old_id:
                continue
            for row in contract_option_rows(active, player):
                if row.get("season") == next_season and row["kind"] in {"team_option", "rookie_option"}:
                    counts[tid] += 2 if row["kind"] == "team_option" else 1
        chosen = counts.most_common(1)[0][0] if counts else next(t["id"] for t in active["teams"] if t["id"] != old_id)
        self.results["new_team_choice"] = {"option_weight_by_team": dict(counts.most_common(5)), "next_season": next_season}
        return next(t for t in active["teams"] if t["id"] == chosen)

    # -- the run --

    def set_user_plan(self) -> dict[str, Any]:
        from nba_gm_data.save import team_rotation_projection
        save = self.load()
        active = self.active(save)
        team_id = save["meta"]["user_team_id"]
        projection = team_rotation_projection(active, save, team_id, integer=True)
        lineup = (save.get("starting_lineups") or {}).get(team_id) or []
        ordered = [pid for pid in lineup if pid in projection]
        ordered += [pid for pid, _ in sorted(projection.items(), key=lambda kv: -kv[1]) if pid not in ordered]
        chosen = ordered[:len(USER_PLAN)]
        minutes = {pid: m for pid, m in zip(chosen, USER_PLAN)}
        minutes.update({pid: 0 for pid in projection if pid not in minutes})
        result = self.runner.action("set_rotation_minutes", save_path=self.save_path, team=self.args.team,
                                    minutes=minutes, locked_player_ids=chosen)
        return {"status": result.get("status"), "reason": result.get("reason"), "plan": minutes}

    def run(self) -> int:
        from nba_gm_data.save import postseason_exit_required
        from nba_gm_data.offseason_calendar import offseason_dates
        args = self.args
        try:
            self.runner.create()
            save = self.load()
            old = self.team(save, args.team)
            self.watch.update(old_team_id=old["id"], old_abbrev=old["abbrev"])
            self.results["old_team"] = {"id": old["id"], "abbrev": old["abbrev"]}
            self.results["user_plan"] = self.set_user_plan()
            self.observe(self.load())
            season_start = int(save["meta"]["season"][:4])
            handover = args.handover_date or (f"{season_start}-11-10" if args.smoke else f"{season_start + 1}-01-12")

            # 1. Play as the user to mid-season.
            self.drive("as the user, to mid-season", lambda s: False, handover, user_mode=True)

            # Side check on a copy: a save with no user team at all.
            if not args.skip_no_team_check:
                self.no_team_trap()

            # 2. The hand-over.
            save = self.load()
            if args.method == "real":
                from nba_gm_data.job_market import release_user_team
                cleared = {"before": team_settings(save, old["id"]),
                           "queues_before": queue_scan(save, old["id"], user_only=True)}
                if args.no_cleanup:
                    save["meta"]["out_of_work"] = {"since": save["state"]["current_date"], "from_team_id": old["id"],
                                                   "how": "fired", "reason": "proof", "offers": [], "declined": []}
                else:
                    cleared["removed"] = release_user_team(save, "proof script hand-over")["cleared"]
                # No offers during the proof: the switch below is the script's choice.
                save["meta"]["out_of_work"]["proof_no_offers"] = True
            else:
                cleared = release_team(save, old["id"], cleanup=not args.no_cleanup)
            self.write(save)
            check = self.load()
            from nba_gm_data.save import human_controlled_team_ids
            self.results["handover"] = {"date": check["state"]["current_date"], "cleared": cleared,
                                        "mark_survives_load": PRE_RELEASE_MARK in check or bool(check["meta"].get("out_of_work")),
                                        "human_set_after": sorted(human_controlled_team_ids(check)),
                                        "ai_sees_team_as_human": old["id"] in set(self.active(check).get("_human_team_ids") or [])}
            self.watch["since"] = check["state"]["current_date"]
            print(f"== hand-over on {check['state']['current_date']}: {self.results['handover']}", flush=True)
            self.checkpoint()

            # 3. Out of work: a month, the deadline, the rest of the season, the playoffs.
            if args.smoke:
                end = (date.fromisoformat(check["state"]["current_date"]) + timedelta(days=31)).isoformat()
                self.drive("out of work (smoke month)", lambda s: False, end, user_mode=False)
                self.finish()
                return 0
            end_year = season_start + 1
            dates = offseason_dates(end_year)

            def season_over(s: dict[str, Any]) -> bool:
                return (s["state"]["phase"] not in {"preseason", "regular_season", "play_in", "playoffs"}
                        and not postseason_exit_required(s))

            self.drive("out of work, through the playoffs", season_over, dates["offseason_opens"], user_mode=False)

            # 4. Hired by another team, before the offseason opens.
            save = self.load()
            new = self.pick_new_team(save, old["id"])
            self.results["new_team"] = {"id": new["id"], "abbrev": new["abbrev"],
                                        "settings_at_switch": team_settings(save, new["id"]),
                                        "ai_items_at_switch": {
                                            "pending_ai_actions": sum(1 for r in records_of(save.get("pending_ai_actions"))
                                                                      if references(r, new["id"])),
                                            "pending_trade_proposals": sum(1 for r in records_of(save.get("pending_trade_proposals"))
                                                                           if references(r, new["id"]))}}
            if args.method == "real":
                from nba_gm_data.job_market import take_over_team as real_take_over
                self.results["new_team"]["take_over"] = real_take_over(self.runner.canonical, save, new["id"])
            else:
                take_over_team(save, new)
            self.write(save)
            print(f"== {self.load()['state']['current_date']}: the save now points at {new['abbrev']}", flush=True)
            self.screen_checks("at the switch", new["abbrev"], old["abbrev"])

            # 5. Offseason opens (options recorded), then the draft, free agency, camp and into next season.
            self.drive("new team, to the offseason opening", lambda s: s["state"]["phase"] == "draft",
                       dates["offseason_opens"], user_mode=True)
            self.screen_checks("offseason opens", new["abbrev"], old["abbrev"])
            self.results["new_team"]["options_record"] = [
                {"name": r.get("name"), "kind": r.get("kind"), "status": r.get("status"), "by": r.get("decided_by")}
                for r in records_of((self.load().get("offseason_decisions") or {}).get("options"))
                if r.get("team_id") == new["id"]]
            self.drive("new team, through the draft and summer", lambda s: False, args.end_date or f"{end_year}-11-15",
                       user_mode=True)
            self.finish()
            return 0
        except Exception as exc:  # noqa: BLE001 - a crash is a finding
            state = None
            try:
                state = self.load().get("state")
            except Exception:  # noqa: BLE001
                pass
            self.results["crash"] = {"error": repr(exc), "traceback": traceback.format_exc()[-4000:], "state": state}
            print(traceback.format_exc(), flush=True)
            try:
                self.finish()
            except Exception:  # noqa: BLE001
                self.checkpoint()
            return 1

    # -- the verdict --

    def finish(self) -> None:
        save = self.load()
        old_id = self.results["old_team"]["id"]
        since = self.watch.get("since") or "9999"
        window = [r for r in self.transactions.values() if r["date"] >= since]
        team_ids = [t["id"] for t in self.active(save).get("teams", [])]
        new_id = (self.results.get("new_team") or {}).get("id")
        by_team: dict[str, Counter[str]] = defaultdict(Counter)
        for row in window:
            for tid in set(row["teams"]):
                by_team[tid][row["type"]] += 1
        others = [t for t in team_ids if t not in {old_id, new_id}]
        types = sorted({row["type"] for row in window})
        self.results["old_team_moves"] = {
            "since": since, "to": save["state"]["current_date"],
            "old_team": dict(by_team[old_id]),
            "ai_average": {t: round(sum(by_team[o][t] for o in others) / max(1, len(others)), 2) for t in types},
            "ai_teams_with_none": {t: sum(1 for o in others if not by_team[o][t]) for t in types},
            "old_team_rows": [r for r in window if old_id in r["teams"]],
        }
        # Minutes: did the coach plan the old team after the hand-over?
        after = [g for g in self.games if g["after_handover"]]
        before = [g for g in self.games if not g["after_handover"]]
        plan = (self.results.get("user_plan") or {}).get("plan") or {}

        def plan_gap(games: list[dict[str, Any]]) -> float | None:
            gaps = [abs(m - plan.get(pid, 0)) for g in games for pid, m, _ in g["lines"] if pid in plan]
            return round(sum(gaps) / len(gaps), 2) if gaps else None

        starters = Counter(tuple(sorted(pid for pid, _, st in g["lines"] if st)) for g in after)
        self.results["old_team_minutes"] = {
            "games_before": len(before), "games_after": len(after),
            "avg_gap_to_typed_plan_before": plan_gap(before),
            "avg_gap_to_typed_plan_after": plan_gap(after[:15]),
            "distinct_starting_fives_after": len(starters),
            "players_used_per_game_after": round(sum(sum(1 for _, m, _ in g["lines"] if m > 0) for g in after) / max(1, len(after)), 2),
            "settings_now": team_settings(save, old_id),
            "settings_ever_after_handover": {
                "typed_minutes_max": max((s["typed_minutes"] for s in self.watch["settings"]), default=0),
                "locked_players_max": max((s["locked_players"] for s in self.watch["settings"]), default=0),
                "trade_wants_any": any(s["trade_wants"] for s in self.watch["settings"]),
            },
            "starting_five_changes": len({tuple(l["five"]) for l in self.watch["lineups"]}),
        }
        options = [r for r in records_of((save.get("offseason_decisions") or {}).get("options")) if r.get("team_id") == old_id]
        self.results["old_team_options"] = [{"name": r.get("name"), "kind": r.get("kind"), "status": r.get("status"),
                                             "by": r.get("decided_by")} for r in options]
        sightings = self.results["queue_sightings"]
        self.results["old_team_queue_summary"] = {
            "steps_with_waiting_items": sum(1 for s in sightings if s["waiting"]),
            "max_waiting": max((s["waiting"] for s in sightings), default=0),
            "keys": sorted({k for s in sightings for k in s["scan"]}),
            "first": next((s for s in sightings if s["waiting"]), None),
            "now": queue_scan(save, old_id),
        }
        self.checkpoint()
        (self.out / "summary.md").write_text(summary_markdown(self.results))
        print((self.out / "summary.md").read_text(), flush=True)


def summarize_checklist(result: dict[str, Any]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in result.items():
        if isinstance(value, list):
            out[key] = len(value)
        elif isinstance(value, (str, int, float, bool)) or value is None:
            out[key] = value
        elif isinstance(value, dict):
            out[key] = {k: (len(v) if isinstance(v, list) else v) for k, v in list(value.items())[:12]
                        if isinstance(v, (list, str, int, float, bool)) or v is None}
    return out


def summary_markdown(r: dict[str, Any]) -> str:
    lines = [f"# Team hand-over proof ({r['engine']} engine, seed {r['seed']})", ""]
    old = r.get("old_team") or {}
    new = r.get("new_team") or {}
    lines.append(f"Old team {old.get('abbrev')}, new team {new.get('abbrev', '-')}, cleanup {'on' if r.get('cleanup') else 'off'}, "
                 f"runtime {r.get('runtime_seconds')} s.")
    if r.get("crash"):
        lines += ["", f"**Crashed** at {(r['crash'].get('state') or {}).get('current_date')}: `{r['crash']['error'][:300]}`"]
    h = r.get("handover") or {}
    lines += ["", "## Hand-over", f"- Date {h.get('date')}; human set after: {h.get('human_set_after')}; "
              f"AI planning still sees the team as human: {h.get('ai_sees_team_as_human')}.",
              f"- Settings before: {json.dumps((h.get('cleared') or {}).get('before'))}",
              f"- Queues before: {json.dumps((h.get('cleared') or {}).get('queues_before'))}",
              f"- Cleared: {json.dumps((h.get('cleared') or {}).get('removed'))}"]
    moves = r.get("old_team_moves") or {}
    if moves:
        lines += ["", f"## The old team's moves, {moves.get('since')} to {moves.get('to')}", "",
                  "| Move | Old team | AI average | AI teams with none |", "|---|---:|---:|---:|"]
        for t, avg in sorted((moves.get("ai_average") or {}).items()):
            lines.append(f"| {t} | {moves['old_team'].get(t, 0)} | {avg} | {moves['ai_teams_with_none'].get(t)} |")
    m = r.get("old_team_minutes") or {}
    if m:
        lines += ["", "## The old team's minutes", f"- {json.dumps(m)}"]
    if r.get("old_team_options") is not None:
        lines += ["", f"## The old team's option decisions", f"- {json.dumps(r.get('old_team_options'))}"]
    q = r.get("old_team_queue_summary") or {}
    if q:
        lines += ["", "## Left waiting in the user's queues for the old team",
                  f"- Steps with waiting items: {q.get('steps_with_waiting_items')}, most at once {q.get('max_waiting')}, "
                  f"kinds {q.get('keys')}", f"- First: {json.dumps(q.get('first'))}", f"- At the end: {json.dumps(q.get('now'))}"]
    if r.get("stuck"):
        lines += ["", "## Where the sim stopped and waited for the user"] + [f"- {json.dumps(s)}" for s in r["stuck"]]
    for label, check in (r.get("screen_checks") or {}).items():
        lines += ["", f"## New team's screens: {label} ({check.get('date')}, {check.get('phase')})",
                  f"- Pending options for the user: {json.dumps(check.get('pending_options_for_user'))}",
                  f"- New team's staff windows: {json.dumps(check.get('staff_windows_new_team'))}"]
        for row in check.get("screens", []):
            lines.append(f"- {row['screen']} {json.dumps(row.get('payload'))}: "
                         + (f"ok, status {row.get('status')}, reason {row.get('reason')}, mentions new/old "
                            f"{row.get('mentions_new')}/{row.get('mentions_old')}, team fields {row.get('team_fields')}, "
                            f"detail {json.dumps(row.get('detail'), default=str)[:400]}" if row.get("ok") else f"ERROR {row.get('error')}"))
    if new.get("options_record") is not None:
        lines += ["", f"- New team's option records after the offseason opened: {json.dumps(new.get('options_record'))}"]
    if r.get("no_team_trap"):
        lines += ["", "## A save with no user team at all (side check on a copy)"]
        for row in r["no_team_trap"]:
            lines.append(f"- {row['screen']}: " + (f"ok, status {row.get('status')}, Golden State mentions {row.get('shows_gsw')}"
                                                   if row.get("ok") else f"ERROR {row.get('error')}"))
    return "\n".join(lines) + "\n"


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--engine", choices=("current", "stage2"), default="stage2")
    p.add_argument("--seed", type=int, default=20261201)
    p.add_argument("--team", default="MIA", help="the user's team, handed to the AI mid-season")
    p.add_argument("--new-team", default="auto", help="team the save is pointed at after the playoffs (auto: most undecided options)")
    p.add_argument("--handover-date", default=None)
    p.add_argument("--end-date", default=None)
    p.add_argument("--method", choices=("real", "patch"), default="real",
                   help="real: the game's own out-of-work status (job_market.py); patch: this script's stand-in")
    p.add_argument("--no-cleanup", action="store_true", help="hand over without clearing the user's settings and queues")
    p.add_argument("--skip-no-team-check", action="store_true")
    p.add_argument("--smoke", action="store_true", help="short run: hand over in November, sim one month, stop")
    p.add_argument("--out", required=True)
    return p.parse_args()


def main() -> int:
    return Probe(parse_args()).run()


if __name__ == "__main__":
    raise SystemExit(main())
