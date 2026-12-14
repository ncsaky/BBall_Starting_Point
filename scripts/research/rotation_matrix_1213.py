"""PASS2-1213 worker R: the rotation scenario matrix on a real save (docs/agents/tasks/second-season-1213.md, the
"guard injury, then a second starter out ..." bullet).

Takes a fresh copy of the Washington fixture (output/pass2-1213/base/feb05, cloned with `cp -c` into
output/pass2-1213/R/matrix-saves, deleted afterwards), plays it to the evening of Feb 6 2031, and for Washington's
next game (Feb 7 against Atlanta) runs, with the server's own functions and no browser:

  scenarios, in order: a guard injury, then a second starter out, then a reserve also out, then the guard back with
  his minutes eased in, then everyone healthy; each with no plans, one plan and two overlapping plans;
  extras: Auto with a small pin, a rest, a new injury after saving a plan (a next-game pick, "Save as plan"), a trade
  of a planned player, a released player, a new signing, a reload.

Each row records the plan the page shows and the plan the game used, the minutes total (240, nobody over 48), the
starting five (no out player, guard + wing + big, nobody with 0 minutes) and whether the five and the minutes equal
what the game itself used for that game (the pool after the return ramp and the GM's numbers, sim.pinned_game_pool,
and the five handed to sim.game_starters). The game is then played in memory; the box score is shown but not judged
(in-game coaching, fouls and fatigue move real minutes).

Injuries are written the way the game's health pass leaves them (an injury event plus the player's health state);
the plan steps, Auto, the rest, the trade, the release and the signing go through app_actions' own handlers.

Usage (from the repo root or a worktree):
  PYTHONPATH=src nice -n 5 .venv/bin/python scripts/research/rotation_matrix_1213.py [--playoffs] [--keep]
Writes output/pass2-1213/R/matrix.md and matrix.json (under the main checkout when run from a worktree).
"""
from __future__ import annotations

import argparse
import copy
import re
import json
import shutil
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))

from nba_gm_data import app_actions as aa  # noqa: E402
from nba_gm_data import rotation_plans as rp  # noqa: E402
from nba_gm_data import save as sv  # noqa: E402
from nba_gm_data import sim as engine  # noqa: E402
from nba_gm_data.injury_model import main_checkout  # noqa: E402

OUT = (main_checkout(ROOT) or ROOT) / "output" / "pass2-1213"
BASE_DIR = OUT / "base" / "feb05"
SAVE_DIR = OUT / "R" / "matrix-saves"
SAVE_NAME = "was_565705397.json"
SAVE_PATH = SAVE_DIR / SAVE_NAME
TEAM, ABBREV = "team_was", "WAS"
EVENING = "2031-02-06"                      # the base: Feb 5 and 6 played (Washington played Feb 5)
GUARD = "player_ind-tyrese-haliburton"      # starting point guard
BIG = "player_cha-ryan-kalkbrenner"         # starting centre
FALL = "rookie_player_2030-team-was-efe-fall-ii"
WING = "player_was-aj-dybantsa"
SHOOTER = "player_uta-vince-williams-jr"
INJURY_KEYS = ("current_injury_severity", "current_injury_part", "current_injury_label", "current_absence_games",
               "return_absence_games", "games_since_return", "return_rust", "ramp_last_game", "pending_injury",
               "rest_game_id", "rest_date", "rest_reason", "user_rest", "rest_shutdown")
GUARDS, WINGS, BIGS = {"PG", "SG", "G"}, {"SG", "SF", "GF", "F", "WING"}, {"PF", "C", "FC", "F-C", "C-F"}

canonical: dict[str, Any] = {}
names: dict[str, str] = {}
CAP: dict[str, Any] = {}


# ---- small helpers -------------------------------------------------------------------------------------------------

def say(*parts: Any) -> None:
    print(*parts, flush=True)


def copy_save(save: dict[str, Any]) -> dict[str, Any]:
    return json.loads(json.dumps(save, default=str))


def nm(pid: str) -> str:
    return names.get(pid, pid)


def roster_ids(save: dict[str, Any], active: dict[str, Any] | None = None) -> list[str]:
    active = active or sv.canonical_with_save(canonical, save)
    return [p["id"] for p in active.get("players", []) if p.get("team_id") == TEAM]


def state_of(save: dict[str, Any], pid: str) -> dict[str, Any]:
    for state in save.setdefault("health_states", []):
        if state.get("player_id") == pid:
            return state
    from nba_gm_data.health import default_state_dict
    state = default_state_dict(pid, EVENING)
    save["health_states"].append(state)
    return state


def heal_team(save: dict[str, Any], day: str = EVENING) -> None:
    """Everyone on Washington healthy: no injury, no return ramp, no rest; injury events running past today end today."""
    ids = set(roster_ids(save))
    for state in save.get("health_states", []):
        if state.get("player_id") in ids:
            for key in INJURY_KEYS:
                state.pop(key, None)
            state.update({"availability_status": "active", "current_injury_id": None, "return_date": None, "rust": 0.0})
    for event in save.get("injury_events", []):
        if event.get("player_id") in ids and str(event.get("start_date") or "") <= day < str(event.get("return_date") or ""):
            event["return_date"] = day


def injure(save: dict[str, Any], pid: str, *, back: str = "2031-02-20", missed: int = 2, start: str = "2031-02-04") -> None:
    """An injury as the health pass leaves it once it has started (health.activate_pending_injury)."""
    event = {"id": f"injury_matrix-{pid}-{start}", "player_id": pid, "team_id": TEAM, "start_date": start, "return_date": back,
             "severity": "medium", "body_part": "ankle", "body_area": "ankle_foot", "diagnosis": "ankle sprain",
             "expected_days_missed": 16, "expected_games_missed": 8, "plays_injury_game": True, "recurrence": False,
             "surgery": 0, "lasting_rapm_change": 0.0, "status": "generated_injury_v2", "source_ids": ["rotation_matrix_1213"],
             "notes": "Rotation matrix test injury."}
    save.setdefault("injury_events", []).append(event)
    state = state_of(save, pid)
    for key in ("return_absence_games", "games_since_return", "return_rust", "ramp_last_game", "rest_game_id", "rest_date", "rest_reason"):
        state.pop(key, None)
    state.update({"current_injury_id": event["id"], "availability_status": "out", "return_date": back,
                  "current_injury_severity": "medium", "current_injury_part": "ankle", "current_injury_label": "ankle sprain",
                  "rust": 0.0, "current_absence_games": missed})


@contextmanager
def in_memory(save: dict[str, Any]):
    """app_actions handlers on a save held in memory: they load this dict and 'write' it back to the holder."""
    holder = {"save": save}
    with mock.patch.object(aa, "load_save", lambda path: holder["save"]), \
         mock.patch.object(aa, "write_save", lambda path, data, **kw: holder.update(save=data)), \
         mock.patch.object(aa, "team_dashboard", lambda *a, **k: {}):
        yield holder


def act(save: dict[str, Any], handler, *args: Any, **kwargs: Any) -> tuple[dict[str, Any], dict[str, Any]]:
    with in_memory(save) as holder:
        result = handler(*args, **kwargs)
    return result, holder["save"]


def plan_op(save: dict[str, Any], **payload: Any) -> tuple[dict[str, Any], dict[str, Any]]:
    return act(save, aa.rotation_plan_action, ROOT, canonical, SAVE_PATH, {"team": ABBREV, "light": True, **payload})


def clean_restore_points() -> None:
    for pattern in ("*.previous-*", "*.backup-*", "*.checkpoint-*"):
        for path in SAVE_DIR.glob(pattern):
            if path.is_dir():
                shutil.rmtree(path, ignore_errors=True)
            else:
                path.unlink(missing_ok=True)


def on_disk(save: dict[str, Any], handler, *args: Any, **kwargs: Any) -> tuple[Any, dict[str, Any]]:
    """Handlers that read and write the save file themselves (trade, release, signing)."""
    sv.write_save(SAVE_PATH, save, restore_point=False)
    result = handler(*args, **kwargs)
    fresh = sv.ensure_league_save_defaults(sv.load_save(SAVE_PATH), canonical)
    return result, fresh


@contextmanager
def capture():
    """What the game itself uses for Washington's game: the pool after the return ramp and the GM's numbers, the five
    handed to game_starters, and the plan the minutes projection chose last before that."""
    real_pin, real_starters, real_choice = engine.pinned_game_pool, engine.game_starters, rp.plan_for_projection
    real_pool = engine.game_player_pool

    def first_pool(context, game_id, team, mode, game_date=None):
        out = real_pool(context, game_id, team, mode, game_date=game_date)
        CAP.setdefault("step1", {})[team["id"]] = {i["player"]["id"]: round(float(i.get("minutes") or 0.0), 3) for i in out}
        CAP.setdefault("step1_items", {})[team["id"]] = copy.deepcopy(out)
        return out

    def pin(canon, pool, team_id, game_id):
        out = real_pin(canon, pool, team_id, game_id)
        if team_id == TEAM:
            CAP.update(pool={i["player"]["id"]: round(float(i.get("minutes") or 0.0), 3) for i in out},
                       plan_at_game=CAP.get("last_plan", "Healthy"), game_id=str(game_id))
        return out

    def starters(pool, lineup, mode, sixth_men=frozenset()):
        result = real_starters(pool, lineup, mode, sixth_men)
        if any(i["player"].get("team_id") == TEAM for i in pool):
            CAP.update(starters=sorted(result), lineup=list(lineup or []))
        return result

    def choice(canon, save, team_id, roster, out_ids, game_id=None):
        result = real_choice(canon, save, team_id, roster, out_ids, game_id)
        if team_id == TEAM and rp.plans_of(save, team_id):   # (with_plan's own inner call has no plans: not a choice)
            CAP["last_plan"] = (result or {}).get("name") or "Healthy"
        return result

    CAP.clear()
    with mock.patch.object(engine, "pinned_game_pool", pin), mock.patch.object(engine, "game_starters", starters), \
         mock.patch.object(rp, "plan_for_projection", choice), mock.patch.object(engine, "game_player_pool", first_pool):
        yield CAP


def positions(pid: str, active: dict[str, Any]) -> set[str]:
    player = next((p for p in active["players"] if p["id"] == pid), {})
    return set(sv.player_position_tokens(player))


def stale_ids(save: dict[str, Any]) -> dict[str, list[str]]:
    """Player ids under Washington's rotation settings that are not on Washington's roster."""
    here = set(roster_ids(save))
    found: dict[str, list[str]] = {}

    def note(where: str, ids) -> None:
        gone = sorted({str(i) for i in ids if i and str(i) not in here})
        if gone:
            found[where] = [nm(i) for i in gone]
    note("Healthy minutes (rotation_overrides)", ((save.get("rotation_overrides") or {}).get(TEAM) or {}).keys())
    note("players set by you (locked)", (save.get("rotation_locked_player_ids") or {}).get(TEAM) or [])
    note("Auto pins (minutes_rules)", (((save.get("minutes_rules") or {}).get(TEAM) or {}).get("pins") or {}).keys())
    lineup = (save.get("starting_lineups") or {}).get(TEAM) or {}
    note("starting five (starting_lineups)", list((lineup.get("slots") or {}).values()) + [lineup.get("sixth")]
         + list((lineup.get("tonight") or {}).values() if isinstance(lineup.get("tonight"), dict) else []))
    store = (save.get("rotation_plans") or {}).get(TEAM) or {}
    for plan in store.get("plans") or []:
        note(f"plan '{plan.get('name')}' absences", plan.get("without") or [])
        note(f"plan '{plan.get('name')}' minutes", (plan.get("minutes") or {}).keys())
    note("next-game numbers", ((store.get("next_game") or {}).get("pins") or {}).keys())
    return found


# ---- one row ---------------------------------------------------------------------------------------------------------

ROWS: list[dict[str, Any]] = []


def five_problems(five: list[str], minutes: dict[str, float], out: Any, active: dict[str, Any]) -> list[str]:
    """Five different players, nobody out, nobody on 0 minutes, a guard, a wing and a big."""
    tokens = [positions(pid, active) for pid in five]
    issues = []
    if len(set(five)) != 5:
        issues.append(f"{len(set(five))} starters")
    if set(five) & set(out):
        issues.append("an out player starts: " + ", ".join(nm(p) for p in set(five) & set(out)))
    if any(minutes.get(pid, 0) <= 0 for pid in five):
        issues.append("a 0-minute starter")
    cover = {"guard": any(t & GUARDS for t in tokens), "wing": any(t & WINGS for t in tokens), "big": any(t & BIGS for t in tokens)}
    return issues + [f"no {kind}" for kind, ok in cover.items() if not ok]


def check(label: str, plans: str, save: dict[str, Any], *, expect: str | None = None, note: str = "",
          play: bool = True, watch: list[str] | None = None, order: bool = False) -> dict[str, Any]:
    """The page's next-game view, the plausibility checks, then the game itself (in memory, on a copy)."""
    t0 = time.perf_counter()
    active = sv.canonical_with_save(canonical, save)
    names.update({p["id"]: p.get("name") or p["id"] for p in active.get("players", [])})
    view = rp.pregame(ROOT, active, save, TEAM)
    row: dict[str, Any] = {"scenario": label, "plans": plans, "note": note}
    if not view:
        row.update(problem="no game scheduled")
        ROWS.append(row)
        return row
    minutes = view["minutes"]
    out = {pid: reason for pid, reason in view["out"].items() if reason != "contract_only"}
    five = list(view["five"])
    issues = five_problems(five, minutes, out, active)
    total, top = sum(minutes.values()), max(minutes.values() or [0])
    row.update({
        "game": f"{view['game']['date']} {'vs' if view['game']['home'] else 'at'} {view['game']['opponent']}",
        "page_plan": (view.get("plan") or {}).get("name") or "Healthy", "expect": expect,
        "choices": [c["name"] for c in view.get("choices") or []], "picked": view.get("picked"),
        "total": total, "max": top, "minutes_ok": total == 240 and top <= 48,
        "five": [nm(p) for p in five], "five_issues": issues,
        "out": {nm(p): r for p, r in out.items()},
        "eased": {nm(p): f for p, f in (view.get("limited") or {}).items()},
        "pins": {nm(p): v for p, v in (view.get("pins") or {}).items()},
        "minutes": {nm(p): m for p, m in sorted(minutes.items(), key=lambda kv: -kv[1]) if m > 0},
        "watch": {nm(p): minutes.get(p, 0) for p in (watch or [])},
    })
    if play:
        game_save = copy_save(save)
        before = {str(g.get("game_id")) for g in game_save.get("game_results", [])}
        with capture() as cap:
            sv.advance_save(ROOT, canonical, SAVE_PATH, to_date=view["game"]["date"], prepared_save=game_save, persist=False)
        pool = cap.get("pool") or {}
        exact = view["exact"]
        diff = max([abs(float(exact.get(p, 0.0)) - float(pool.get(p, 0.0))) for p in set(exact) | set(pool)] or [0.0])
        whole_game = rp.whole_minutes(pool, rp.TEAM_MINUTES) if pool else {}
        whole_diff = {nm(p): (minutes.get(p, 0), whole_game.get(p, 0)) for p in set(minutes) | set(whole_game)
                      if minutes.get(p, 0) != whole_game.get(p, 0)}
        step1 = (cap.get("step1") or {}).get(TEAM) or {}
        step1_diff = max([abs(float(view["planned"].get(p, 0.0)) - float(step1.get(p, 0.0))) for p in set(view["planned"]) | set(step1)] or [0.0])
        opponent = next(t for t in active["teams"] if t.get("abbrev") == view["game"]["opponent"])
        theirs_before = {i["player"]["id"]: round(float(i.get("minutes") or 0.0), 3) for i in engine.game_player_pool(
            {"canonical": active, "indices": {}, "sim_cache": {}}, view["game"]["id"], opponent, "sandbox-sim", game_date=view["game"]["date"])}
        theirs_game = (cap.get("step1") or {}).get(opponent["id"]) or {}
        theirs_diff = max([abs(theirs_before.get(p, 0.0) - theirs_game.get(p, 0.0)) for p in set(theirs_before) | set(theirs_game)] or [0.0])
        game = next((g for g in game_save.get("game_results", []) if str(g.get("game_id")) == view["game"]["id"]
                     and str(g.get("game_id")) not in before), None)
        lines = [l for l in (game or {}).get("player_lines") or [] if l.get("team_id") == TEAM]
        rested = [e for e in game_save.get("rest_log", []) if e.get("game_id") == view["game"]["id"]]
        row.update({
            "game_plan": cap.get("plan_at_game", "Healthy") if cap.get("pool") is not None else None,
            "five_same": sorted(five) == sorted(cap.get("starters") or []),
            "game_five": [nm(p) for p in cap.get("starters") or []],
            "minutes_same": not whole_diff,
            "minutes_diff": round(diff, 3), "whole_diff": whole_diff, "own_step1_diff": round(step1_diff, 3),
            "opponent_step1_diff": round(theirs_diff, 3),
            # The opponent's players whose minutes changed between the evening before and the game (their news).
            "opponent_changes": {nm(p): (theirs_before.get(p, 0.0), theirs_game.get(p, 0.0)) for p in set(theirs_before) | set(theirs_game)
                                 if abs(theirs_before.get(p, 0.0) - theirs_game.get(p, 0.0)) >= 3},
            "box_starters": [nm(l["player_id"]) for l in lines if l.get("starter")],
            "box_minutes": {nm(l["player_id"]): round(float(l.get("minutes") or 0), 1) for l in lines if float(l.get("minutes") or 0) > 0},
            "game_day_rests": [f"{nm(e.get('player_id'))} ({e.get('team_id', '')[-3:].upper()}, {e.get('kind')})" for e in rested],
        })
        if order and cap.get("step1_items") and pool:
            row["order_check"] = order_check(active, save, cap, pool)
    row["seconds"] = round(time.perf_counter() - t0, 1)
    ROWS.append(row)
    say(f"{label:44s} {plans:10s} page={row['page_plan']:28s} game={row.get('game_plan')!s:28s} "
        f"240={row['minutes_ok']} five_ok={not issues} five_same={row.get('five_same')} whole_same={row.get('minutes_same')} "
        f"exact={row.get('minutes_diff')} own1={row.get('own_step1_diff')} opp1={row.get('opponent_step1_diff')} ({row['seconds']} s)")
    return row


def order_check(active: dict[str, Any], save: dict[str, Any], cap: dict[str, Any], pool: dict[str, float]) -> dict[str, float]:
    """The page's chain fed the engine's own first-step pools for both teams (so the opponent's game-day news is not
    in the way): the largest gap to the game's minutes in the order the page now uses, and in the old order (the
    opponent's pool before its matchup step)."""
    items = cap["step1_items"]
    game = rp.team_next_game(ROOT, active, save, TEAM)

    def replay(context, game_id, team, mode, game_date=None):
        return copy.deepcopy(items[team["id"]])

    gaps = {}
    # The game's own pools already hold the game day's return-from-injury counts: the page's own step for them
    # (rotation_plans._returning, which brings the evening's counts to the game day) is not run on them again.
    with mock.patch.object(engine, "game_player_pool", replay), mock.patch.object(rp, "_returning", lambda item, state, day: item):
        for label, view_game in (("this order", game), ("the old order", {**game, "is_home": True})):
            view = rp.pregame(ROOT, active, save, TEAM, view_game)
            gaps[label] = round(max(abs(float(view["exact"].get(p, 0.0)) - float(pool.get(p, 0.0))) for p in set(view["exact"]) | set(pool)), 3)
    return gaps


def leaks(reply: Any, gone: set[str]) -> list[str]:
    """Departed players' ids anywhere in a reply, except a plan's list of absences (where he is marked as gone)."""
    trimmed = json.loads(json.dumps(reply, default=str))
    for holder in (trimmed, trimmed.get("rotation") or {}):
        for item in holder.get("rotation_plan_list") or []:
            item.pop("without", None)
    text = json.dumps(trimmed)
    return sorted(nm(pid) for pid in gone if pid in text)


def next_box(save: dict[str, Any]) -> str:
    """Washington's next game played on a copy: every box line and the score, as text to compare."""
    game_save = copy_save(save)
    game = rp.team_next_game(ROOT, sv.canonical_with_save(canonical, game_save), game_save, TEAM)
    sv.advance_save(ROOT, canonical, SAVE_PATH, to_date=game["date"], prepared_save=game_save, persist=False)
    result = next(g for g in game_save.get("game_results", []) if str(g.get("game_id")) == str(game["game_id"]))
    return json.dumps({"score": [result.get("home_score"), result.get("away_score")],
                       "lines": sorted([l.get("player_id"), l.get("minutes"), l.get("points"), l.get("rebounds"), l.get("assists")]
                                       for l in result.get("player_lines") or [])}, default=str)


def departed_check(save: dict[str, Any]) -> dict[str, Any]:
    """After a roster move: what the chart is sent before any change, then a Set and a plan pick (each on a copy): no
    departed player's id in the replies or the save afterwards, the plan naming him marked; and the next game played
    from the save as it was and with those ids dropped is the same game."""
    here = set(roster_ids(save))
    gone = rp.departed_ids(save, TEAM, here)
    active = sv.canonical_with_save(canonical, save)
    chart = sv.rotation_slice(ROOT, active, copy_save(save), TEAM)
    marked = {item["name"]: item["left"] for item in chart.get("rotation_plan_list") or [] if item.get("left")}
    minutes = {pid: int(round(float(row.get("minutes_projection") or 0))) for pid, row in chart["rows"].items()}
    set_reply, after_set = act(copy_save(save), aa.set_rotation_minutes_action, ROOT, canonical, SAVE_PATH,
                               {"team": ABBREV, "minutes": minutes, "light": True})
    view = rp.pregame(ROOT, active, save, TEAM)
    pick_reply, after_pick = plan_op(copy_save(save), op="pick", plan="", game_id=view["game"]["id"])
    pruned = copy_save(save)
    rp.drop_departed(pruned, TEAM, here)
    return {"gone": sorted(nm(p) for p in gone), "marked": marked,
            "chart_leaks": leaks(chart, gone),
            "set": set_reply.get("status"), "set_leaks": leaks(set_reply, gone), "after_set": stale_ids(after_set),
            "pick": pick_reply.get("status"), "pick_leaks": leaks(pick_reply, gone), "after_pick": stale_ids(after_pick),
            "same_game": next_box(save) == next_box(pruned)}


def departed_note(info: dict[str, Any]) -> str:
    allowed = lambda found: {k: v for k, v in found.items() if not k.endswith("absences")}
    return (f"left the team: {', '.join(info['gone']) or 'nobody'}; marked: "
            + ("; ".join(f"'{k}': {v}" for k, v in info["marked"].items()) or "none")
            + f" · chart sends departed ids: {info['chart_leaks'] or 'none'}"
            + f" · Set ({info['set']}): reply {info['set_leaks'] or 'clean'}, save after {allowed(info['after_set']) or 'clean'}"
            + f" · pick ({info['pick']}): reply {info['pick_leaks'] or 'clean'}, save after {allowed(info['after_pick']) or 'clean'}"
            + f" · next game with and without those ids identical: {'yes' if info['same_game'] else 'NO'}")


# ---- the run ---------------------------------------------------------------------------------------------------------

def prepare() -> dict[str, Any]:
    if SAVE_DIR.exists():
        shutil.rmtree(SAVE_DIR)
    SAVE_DIR.mkdir(parents=True)
    for path in BASE_DIR.iterdir():
        if path.is_file() and not path.name.startswith("."):
            subprocess.run(["cp", "-c", str(path), str(SAVE_DIR / path.name)], check=True)
    canonical.update(aa.load_app_canonical(ROOT))
    save = sv.ensure_league_save_defaults(sv.load_save(SAVE_PATH), canonical)
    sv.advance_save(ROOT, canonical, SAVE_PATH, to_date=EVENING, prepared_save=save, persist=False)
    heal_team(save)
    return save


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--playoffs", action="store_true", help="also play on to Washington's first playoff game")
    parser.add_argument("--keep", action="store_true", help="keep the save copy afterwards")
    parser.add_argument("--playoffs-only", action="store_true",
                        help="rerun only the playoff row; keep the other rows from the last matrix.json")
    args = parser.parse_args()
    started = time.perf_counter()
    healthy = prepare()
    active = sv.canonical_with_save(canonical, healthy)
    names.update({p["id"]: p.get("name") or p["id"] for p in active.get("players", [])})
    usual = sv.rotation_plans(active, healthy, TEAM)[1]
    lineup = ((healthy.get("starting_lineups") or {}).get(TEAM) or {}).get("slots") or {}
    starters = set(lineup.values())
    reserve = max((pid for pid in usual if pid not in starters and pid not in {GUARD, BIG}), key=lambda pid: usual[pid])
    say("usual minutes:", {nm(p): round(m) for p, m in sorted(usual.items(), key=lambda kv: -kv[1])})
    say("reserve:", nm(reserve), "GM's five:", [nm(p) for p in lineup.values()])
    if args.playoffs_only:
        last = json.loads((OUT / "R" / "matrix.json").read_text())
        ROWS[:] = [row for row in last["rows"] if not str(row.get("scenario", "")).startswith("Playoff game")]
        playoff_note = playoffs(healthy)
        write_report(usual, reserve, lineup, last["moves"], playoff_note, last.get("seconds", 0))
        if not args.keep:
            shutil.rmtree(SAVE_DIR, ignore_errors=True)
        return

    # Plans, made on the healthy team with the plan handler ("+" on the chart).
    _, one = plan_op(copy_save(healthy), op="create", without=[GUARD], name="Guard out")
    _, two = plan_op(copy_save(one), op="create", without=[GUARD, BIG], name="Guard + big out")
    setups = {"no plans": healthy, "one plan": one, "two plans": two}

    def scenario(base: dict[str, Any], step: int) -> dict[str, Any]:
        save = copy_save(base)
        if step == 4:                                   # the guard is back tonight, eased in; the others still out
            injure(save, GUARD, back="2031-02-07", missed=8)
        elif step in (1, 2, 3):
            injure(save, GUARD)
        if step in (2, 3, 4):
            injure(save, BIG)
        if step in (3, 4):
            injure(save, reserve)
        return save

    labels = {1: "1. guard out", 2: "2. + second starter out", 3: f"3. + reserve out ({nm(reserve)})",
              4: "4. guard back, minutes eased in", 5: "5. everyone healthy"}
    expected = {(1, "one plan"): "Guard out", (1, "two plans"): "Guard out",
                (2, "one plan"): "Guard out", (2, "two plans"): "Guard + big out",
                (3, "one plan"): "Guard out", (3, "two plans"): "Guard + big out"}
    for step in range(1, 6):
        for key, base in setups.items():
            check(labels[step], key, scenario(base, step), expect=expected.get((step, key), "Healthy"),
                  watch=[GUARD] if step == 4 else None, order=step == 1 and key == "no plans")

    # Auto with a small pin (scenario 2, no plans): Auto on, then one player nudged 3 minutes up and Set.
    save = scenario(healthy, 2)
    preview, _ = act(copy_save(save), aa.minutes_plan_action, ROOT, canonical, SAVE_PATH,
                     {"team": ABBREV, "mode": "rule", "youth": 50}, apply=False)
    ruled = (preview.get("minutes") or {})
    pick = max((p for p in ruled if p not in starters and ruled[p] > 0), key=lambda p: ruled[p])
    pin = int(ruled[pick]) + 3
    _, save = act(save, aa.minutes_plan_action, ROOT, canonical, SAVE_PATH,
                  {"team": ABBREV, "mode": "rule", "youth": 50, "pins": {pick: pin}, "light": True}, apply=True)
    row = check("Auto + small pin (scenario 2)", "no plans", save, expect="Healthy", watch=[pick],
                note=f"Auto (Win now / Youth 50) with {nm(pick)} pinned at {pin} (the rule gave {ruled[pick]})")
    row["pin_kept"] = row["watch"].get(nm(pick)) == pin

    # A rest: the GM rests a healthy starter for one game (everyone else healthy, two plans saved).
    save = copy_save(two)
    result, save = act(save, aa.set_player_rest_action, ROOT, canonical, SAVE_PATH, {"player_id": SHOOTER, "games": 1})
    check("Rest: a healthy starter rested", "two plans", save, expect="Healthy",
          note=f"{nm(SHOOTER)} rested for the next game ({result.get('status')}); no plan names him")

    # A new injury after saving a plan.
    save = scenario(two, 1)
    _, save = plan_op(save, op="pick", plan=(rp.plans_of(save, TEAM)[0]["id"]))   # the GM picks "Guard out" for the game
    injure(save, BIG, missed=0)
    check("New injury after picking a plan", "two plans", save, expect="Guard out",
          note=f"'Guard out' picked for the next game, then {nm(BIG)} hurt: the GM's pick wins while it still applies")
    save = scenario(healthy, 1)
    result, save = plan_op(save, op="save_next", name="Saved from the game")
    injure(save, WING, missed=0)
    check("New injury after 'Save as plan'", "saved plan", save, expect="Saved from the game",
          note=f"Save as plan with the guard out ({result.get('status')}), then {nm(WING)} hurt: its absences are "
               f"still all true, so it applies and the coach covers {nm(WING)}")

    # Roster moves on the guard-out state with two plans: trade a planned player, release one, sign one, reload.
    save = scenario(two, 1)
    moves: dict[str, Any] = {}
    traded = trade_away(save, BIG)
    if traded:
        save = traded["save"]
        moves["trade"] = traded["summary"]
        row = check("Trade: a planned player leaves", "two plans", save, expect="Guard out",
                    note=traded["summary"] + "; 'Guard + big out' names him and must never apply again")
        row["stale"] = stale_ids(save)
        row["departed"] = departed_check(save)
        say("after the trade:", departed_note(row["departed"]))
        # Even with Washington's other starters out the two-player plan stays off.
        probe = copy_save(save)
        injure(probe, WING, missed=0)
        row = check("Trade: later absences", "two plans", probe, expect="Guard out",
                    note=f"then {nm(WING)} hurt too: still 'Guard out', never the plan naming the traded player")
        row["stale"] = stale_ids(probe)
    else:
        moves["trade"] = "no acceptable trade found for him (see the log)"
    released = release(save)
    if released:
        save = released["save"]
        moves["release"] = released["summary"]
        row = check("Released player", "two plans", save, expect="Guard out", note=released["summary"])
        row["stale"] = stale_ids(save)
        row["departed"] = departed_check(save)
        say("after the release:", departed_note(row["departed"]))
    signed = sign(save)
    if signed:
        save = signed["save"]
        moves["signing"] = signed["summary"]
        row = check("New signing", "two plans", save, expect="Guard out", note=signed["summary"], watch=[signed["player_id"]])
        row["stale"] = stale_ids(save)
        healthy_probe = copy_save(save)
        heal_team(healthy_probe)
        check("New signing, everyone healthy", "two plans", healthy_probe, expect="Healthy", watch=[signed["player_id"]],
              note="his Healthy minutes: not in any plan, never in the GM's minutes")
    # Reload: write, read back, compare every rotation setting and the next game's view.
    before_view = rp.pregame(ROOT, sv.canonical_with_save(canonical, save), save, TEAM)
    sv.write_save(SAVE_PATH, save, restore_point=False)
    reloaded = sv.ensure_league_save_defaults(sv.load_save(SAVE_PATH), canonical)
    keys = ("rotation_overrides", "rotation_locked_player_ids", "minutes_rules", "starting_lineups", "rotation_plans")
    lost = [key for key in keys if json.dumps((save.get(key) or {}).get(TEAM), sort_keys=True, default=str)
            != json.dumps((reloaded.get(key) or {}).get(TEAM), sort_keys=True, default=str)]
    after_view = rp.pregame(ROOT, sv.canonical_with_save(canonical, reloaded), reloaded, TEAM)
    same_view = all(before_view.get(k) == after_view.get(k) for k in ("minutes", "five", "plan", "pins", "out"))
    row = check("Reload", "two plans", reloaded, expect="Guard out",
                note=f"written and read back: settings changed: {lost or 'none'}; next-game view identical: {same_view}")
    row["reload_lost"], row["reload_same_view"] = lost, same_view
    # Determinism: the first row again.
    check("Repeat of row 1 (same answer?)", "no plans", scenario(healthy, 1), expect="Healthy")

    # An away game (Feb 11 at Orlando): the engine's matchup step for the away team reads the home team's nudged pool.
    away = copy_save(healthy)
    sv.advance_save(ROOT, canonical, SAVE_PATH, to_date="2031-02-10", prepared_save=away, persist=False)
    heal_team(away, "2031-02-10")
    check("Away game, everyone healthy (Feb 11 at ORL)", "no plans", away, expect="Healthy", order=True)
    injure(away, GUARD, start="2031-02-09")
    check("Away game, guard out (Feb 11 at ORL)", "no plans", away, expect="Healthy", order=True)

    playoff_note = playoffs(healthy) if args.playoffs else "not run (add --playoffs)"
    write_report(usual, reserve, lineup, moves, playoff_note, time.perf_counter() - started)
    if not args.keep:
        shutil.rmtree(SAVE_DIR, ignore_errors=True)


# ---- roster moves through the server's handlers --------------------------------------------------------------------

def salary(active: dict[str, Any], pid: str) -> float:
    """This season's salary (transactions.current_salary on his first contract row)."""
    from nba_gm_data.transactions import current_salary
    table = active.setdefault("_matrix_contracts", {})
    if not table:
        for contract in active.get("contracts", []):
            table.setdefault(contract.get("player_id"), contract)
    return float(current_salary(table.get(pid)) or 0.0)


def trade_away(save: dict[str, Any], pid: str) -> dict[str, Any] | None:
    """A one-for-one trade of `pid` the other team accepts and the cap allows (transactions.evaluate_trade, the trade
    builder's own evaluation), applied with the trade handler."""
    from nba_gm_data.transactions import evaluate_trade
    active = sv.canonical_with_save(canonical, save)
    mine = salary(active, pid)
    others = [p for p in active["players"] if str(p.get("team_id") or "").startswith("team_") and p.get("team_id") != TEAM
              and "lebron" not in str(p.get("name", "")).lower()]
    pool = sorted((p for p in others if mine and 0.75 * mine <= salary(active, p["id"]) <= 1.1 * mine),
                  key=lambda p: (float(p.get("current_ability") or 0.0), p["id"]))
    for other in pool[:14]:
        try:
            candidate = evaluate_trade(active, TEAM, other["team_id"], [{"kind": "player", "value": pid}],
                                       [{"kind": "player", "value": other["id"]}], seed=1, date=save["state"]["current_date"])
        except Exception as error:  # noqa: BLE001
            say("trade: skip", other.get("name"), error)
            continue
        legal = str((candidate.get("legality") or {}).get("status") or "legal") == "legal"
        ok = legal and aa.partner_has_accepted(candidate, TEAM)
        say("trade try:", nm(pid), "for", other.get("name"), other["team_id"], "accepted" if ok else f"no (legal {legal})")
        if not ok:
            continue
        result, fresh_save = on_disk(save, aa.apply_trade_candidate_action, canonical, SAVE_PATH, {"candidate": candidate, "source": "builder"})
        status = result.get("status") or (result.get("result") or {}).get("status")
        if pid not in roster_ids(fresh_save):
            names[other["id"]] = other.get("name") or other["id"]
            return {"save": fresh_save, "summary": f"{nm(pid)} traded to {other['team_id'][-3:].upper()} for {other.get('name')} ({status})",
                    "player_id": other["id"]}
        say("trade apply:", status)
    return None


def release(save: dict[str, Any]) -> dict[str, Any] | None:
    active = sv.canonical_with_save(canonical, save)
    usual = sv.rotation_plans(active, save, TEAM)[1]
    ids = [p for p in roster_ids(save, active) if p not in {GUARD, BIG, WING, SHOOTER}]
    # Someone the GM's settings hold (the Healthy minutes, a plan's minutes), so the release leaves ids behind to check.
    held = set(((save.get("rotation_overrides") or {}).get(TEAM) or {})) | {pid for plan in rp.plans_of(save, TEAM) for pid in plan.get("minutes") or {}}
    pid = min(ids, key=lambda p: (p not in held, usual.get(p, 0.0), p))
    five_before = ((save.get("starting_lineups") or {}).get(TEAM) or {}).get("slots")
    result, fresh = on_disk(save, aa.waive_player_action, ROOT, canonical, SAVE_PATH, {"player_id": pid})
    five_after = ((fresh.get("starting_lineups") or {}).get(TEAM) or {}).get("slots")
    kept = "kept" if five_before == five_after else ("dropped (the coach picks again)" if not five_after else "changed")
    return {"save": fresh, "summary": f"{nm(pid)} waived ({result.get('status')}, {round(usual.get(pid, 0))} usual minutes); "
                                      f"the GM's saved five was {kept}"}


def sign(save: dict[str, Any]) -> dict[str, Any] | None:
    active = sv.canonical_with_save(canonical, save)
    free = sorted((p for p in active["players"] if not p.get("team_id")), key=lambda p: -float(p.get("current_ability") or 0.0))
    sv.write_save(SAVE_PATH, save, restore_point=False)
    for player in free[:25]:
        for aav in (1.2, 2.0, 3.0):
            quote = aa.free_agent_offer_quote_action(canonical, SAVE_PATH, {"team": ABBREV, "player_id": player["id"], "years": 1, "aav_millions": aav})
            terms = quote.get("player_terms") or {}
            if not (quote.get("quote") or {}).get("ok", True) or not terms.get("accepts"):
                continue
            result = aa.submit_free_agent_offer_action(canonical, SAVE_PATH, {"team": ABBREV, "player_id": player["id"], "years": 1,
                                                                               "aav_millions": aav, "auto_apply": True})
            fresh = sv.ensure_league_save_defaults(sv.load_save(SAVE_PATH), canonical)
            if player["id"] in roster_ids(fresh):
                names[player["id"]] = player.get("name") or player["id"]
                return {"save": fresh, "player_id": player["id"],
                        "summary": f"{player.get('name')} ({player.get('position')}) signed, 1 year at ${aav}M ({result.get('status')})"}
    say("signing: nobody accepted")
    return None


def playoffs(healthy: dict[str, Any]) -> str:
    """Play on in memory (one plan, the guard out until June) into the postseason. Each day: what the Next game view
    finds. Game 1: checked like every other row. Game 2: the GM picks Healthy for it and sets one player's number;
    checked, then played: the pick and the number apply to that game and are over after it."""
    save = copy_save(healthy)
    _, save = plan_op(save, op="create", without=[GUARD], name="Guard out")
    injure(save, GUARD, back="2031-06-30")
    t0 = time.perf_counter()
    sv.advance_save(ROOT, canonical, SAVE_PATH, to_date="2031-04-12", prepared_save=save, persist=False)
    say("regular season done in", round(time.perf_counter() - t0), "s; record", (save.get("team_records") or {}).get(TEAM, {}).get("wins"),
        "-", (save.get("team_records") or {}).get(TEAM, {}).get("losses"))
    seen: list[str] = []
    played = 0
    pinned: tuple[str, int] | None = None
    for _ in range(12):
        active = sv.canonical_with_save(canonical, save)
        view = rp.pregame(ROOT, active, save, TEAM)
        day = f"{save['state']['current_date']} ({save['state'].get('phase')})"
        number = re.search(r"-g(\d+)-", str((view or {}).get("game", {}).get("id") or ""))
        seen.append(f"{day}: Next game view " + (f"finds game {number.group(1) if number else '?'} on {view['game']['date']} "
                                                 f"{'vs' if view['game']['home'] else 'at'} {view['game']['opponent']}"
                                                 if view else "finds no game"))
        say(seen[-1])
        if view and played == 0:
            check(f"Playoff game {number.group(1) if number else ''} ({view['game']['date']})", "one plan", save,
                  expect="Guard out", note="; ".join(seen[-4:]), order=True)
        elif view and played == 1:
            _, save = plan_op(save, op="pick", plan="healthy", game_id=view["game"]["id"])
            picked = rp.pregame(ROOT, active, save, TEAM)
            pid = max((p for p, m in picked["base"].items() if m <= 44), key=lambda p: picked["base"][p])
            pinned = (pid, int(round(picked["base"][pid])) + 2)
            result, save = plan_op(save, op="next_minutes", pins={pid: pinned[1]}, game_id=view["game"]["id"])
            row = check(f"Playoff game {number.group(1) if number else ''} ({view['game']['date']}): Healthy picked, a number set",
                        "one plan", save, expect="Healthy", watch=[pid], order=True,
                        note=f"{seen[-1]}; the GM picks Healthy for this game and sets {nm(pid)} to {pinned[1]} ({result.get('status')})")
            row["pin_kept"] = row["watch"].get(nm(pid)) == pinned[1]
        target = sv.next_event_date(ROOT, canonical, save)
        if not target:
            break
        with capture() as cap:
            sv.advance_save(ROOT, canonical, SAVE_PATH, to_date=target, prepared_save=save, persist=False)
        if cap.get("pool") is None:
            continue
        played += 1
        if played == 2:
            entry = rp.next_game_entry(save, TEAM)
            later = rp.pregame(ROOT, sv.canonical_with_save(canonical, save), save, TEAM)
            game_used = (f"the game used '{cap.get('plan_at_game')}' and {nm(pinned[0])} {cap['pool'].get(pinned[0])}"
                         if pinned else "")
            after = (f"after game 2: {game_used}; the pick and the number are "
                     f"{'over' if entry is None else 'STILL THERE'}; the Next game view then shows "
                     + (f"{later['game']['date']} {'vs' if later['game']['home'] else 'at'} {later['game']['opponent']} "
                        f"(plan {(later.get('plan') or {}).get('name') or 'Healthy'}, picked {later.get('picked')}, numbers {later.get('pins') or 'none'})"
                        if later else "no game"))
            ROWS[-1]["note"] = (ROWS[-1].get("note") or "") + "; " + after
            return "; ".join(seen) + "; " + after
    return "Washington did not play two postseason games in the steps run: " + "; ".join(seen)


# ---- the report ------------------------------------------------------------------------------------------------------

def yes(value: Any) -> str:
    return "yes" if value is True else "NO" if value is False else "-"


def write_report(usual, reserve, lineup, moves, playoff_note, seconds) -> None:
    (OUT / "R").mkdir(parents=True, exist_ok=True)
    (OUT / "R" / "matrix.json").write_text(json.dumps({"rows": ROWS, "moves": moves, "playoffs": playoff_note, "seconds": round(seconds)},
                                                              indent=1, default=str))
    lines = ["# Rotation scenario matrix (PASS2-1213, worker R)", "",
             f"Washington fixture (feb05 copy) played to the evening of Feb 6 2031; every row is Washington's next game "
             f"(Feb 7 vs Atlanta) unless it says otherwise. Run time {round(seconds)} s. Script: "
             "`scripts/research/rotation_matrix_1213.py`.", "",
             "Plans: **Guard out** = without " + nm(GUARD) + "; **Guard + big out** = without " + nm(GUARD) + ", " + nm(BIG) +
             f". Reserve: {nm(reserve)} ({round(usual.get(reserve, 0))} usual minutes). The GM's five: "
             + ", ".join(nm(p) for p in lineup.values()) + ".", "",
             "Columns: *page* = the plan the chart shows for the game; *game* = the plan the game's own minutes step used; "
             "*rule* = what the choice rule says; *240* = whole minutes add up to 240, nobody over 48; *five ok* = five "
             "different players, nobody out, nobody on 0 minutes, a guard, a wing and a big; *five = game* and "
             "*minutes = game* = the chart's five and minutes are exactly what the game itself used before tip-off.", "",
             "| Scenario | Plans | page | game | rule | 240 | five ok | five = game | minutes = game | Five | Notes |",
             "|---|---|---|---|---|---|---|---|---|---|---|"]
    for row in ROWS:
        notes = [row.get("note") or ""]
        if row.get("five_issues"):
            notes.append("five: " + "; ".join(row["five_issues"]))
        if row.get("eased"):
            notes.append("eased in: " + ", ".join(f"{k} {round(v * 100)}%" for k, v in row["eased"].items()))
        if row.get("watch"):
            notes.append("minutes: " + ", ".join(f"{k} {v}" for k, v in row["watch"].items()))
        if row.get("pin_kept") is not None:
            notes.append(f"pin kept: {yes(row['pin_kept'])}")
        if "stale" in row:
            notes.append("ids held until the GM's next change: " + ("none" if not row["stale"] else "; ".join(f"{k}: {', '.join(v)}" for k, v in row["stale"].items())))
        if row.get("whole_diff"):
            notes.append("whole minutes differ (chart, game): " + ", ".join(f"{k} {v[0]} vs {v[1]}" for k, v in row["whole_diff"].items()))
        if row.get("minutes_diff"):
            notes.append(f"exact minutes within {row['minutes_diff']} (own planned minutes within {row.get('own_step1_diff')}, "
                         f"the opponent's within {row.get('opponent_step1_diff')})")
        if row.get("five_same") is False:
            notes.append("game's five: " + ", ".join(row.get("game_five") or []))
        if row.get("opponent_changes"):
            notes.append("the opponent's news since the evening before: " + ", ".join(
                f"{k} {round(v[0])} -> {round(v[1])}" for k, v in row["opponent_changes"].items()))
        if row.get("order_check"):
            notes.append("fed the game's own first-step pools, the page's minutes are within "
                         + ", ".join(f"{v} ({k})" for k, v in row["order_check"].items()))
        if row.get("departed"):
            notes.append(departed_note(row["departed"]))
        if row.get("game_day_rests"):
            notes.append("rested on game day: " + ", ".join(row["game_day_rests"]))
        shown = row.get("page_plan") if not str(row.get("page_plan", "")).startswith("(") else row.get("game_plan")
        rule_ok = shown == row.get("expect")
        lines.append(f"| {row['scenario']} | {row['plans']} | {row.get('page_plan')} | {row.get('game_plan')} | "
                     f"{row.get('expect')}{'' if rule_ok else ' (DIFFERENT)'} | {yes(row.get('minutes_ok'))} ({row.get('total')}, max {row.get('max')}) | "
                     f"{yes(not row.get('five_issues'))} | {yes(row.get('five_same'))} | {yes(row.get('minutes_same'))} | "
                     f"{', '.join(row.get('five') or [])} | {' · '.join(n for n in notes if n)} |")
    lines += ["", "## Roster moves", ""] + [f"- {k}: {v}" for k, v in moves.items()]
    lines += ["", "## Playoff game", "", f"- {playoff_note}", "",
              "## Each row's minutes (chart) and the box score (in-game coaching; not judged)", ""]
    for row in ROWS:
        lines.append(f"- **{row['scenario']} / {row['plans']}**: chart {row.get('minutes')}; box starters "
                     f"{row.get('box_starters')}; box minutes {row.get('box_minutes')}")
    (OUT / "R" / "matrix.md").write_text("\n".join(lines) + "\n")
    say("wrote", OUT / "R" / "matrix.md")


if __name__ == "__main__":
    main()
