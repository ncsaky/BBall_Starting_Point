#!/usr/bin/env python3
"""PLAYER-FRIENDS: hands-off Stage 2 seasons with friendships on or off, to compare how often stars move, how often
moves land a player with a friend, and how often trade requests name teams (docs/agents/tasks/player-friends.md).

"off" empties the friendship book (player_friends.ensure stores none), so every effect is zero: the game as it was.
Snapshots each star's team (expected minutes at star level) whenever the season label changes, and keeps the mood
events (trade requests and the teams they name) and the friendship book from the final save.

  PYTHONPATH=src .venv/bin/python scripts/probe_player_friends.py run --friends on --seasons 2 --out output/friends/on
  PYTHONPATH=src .venv/bin/python scripts/probe_player_friends.py analyze output/friends/off output/friends/on
"""
from __future__ import annotations

import argparse
import gc
import json
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))


_START: dict[str, Any] = {}


def snapshot(save: dict[str, Any]) -> dict[str, Any]:
    from nba_gm_data.player_people import _current_team, standing
    if not _START:
        root = Path(__file__).resolve().parents[1]
        _START["players"] = [{"id": p["id"], "team_id": p.get("team_id")} for p in json.loads(
            (root / "data/canonical/universe_2026_27_offseason.json").read_text())["players"]]
        _START["_allow_internal_caches"] = True
    expected = (save.get("player_people") or {}).get("expected_minutes") or {}
    teams = {pid: _current_team(_START, save, pid) for pid in expected}   # starting rosters plus the save's moves
    return {"season": (save.get("meta") or {}).get("season"), "date": (save.get("state") or {}).get("current_date"),
            "teams": teams, "stars": sorted(pid for pid, m in expected.items() if standing(m) == "star")}


def run(args: argparse.Namespace) -> int:
    import s2_multiseason as s2
    import ten_season_soak as soak
    from nba_gm_data import player_friends
    from nba_gm_data.save import load_save

    if args.friends == "off":
        def no_friends(canonical, save):
            book = {"version": player_friends.VERSION, "season": str((save.get("meta") or {}).get("season") or ""),
                    "players": {}, "ledger_seasons": len(save.get("franchise_ledger") or {})}
            save[player_friends.STORE_KEY] = book
            return book
        player_friends.ensure = no_friends
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    original = soak.SoakRunner.action
    seen: dict[str, Any] = {"season": None, "snaps": []}

    def action(self: Any, name: str, **payload: Any) -> dict[str, Any]:
        if name == "set_rotation_minutes":
            return {"status": "skipped", "reason": "the coach decides minutes in this run"}
        result = original(self, name, **payload)
        path = self.payload.get("save_path")
        if path and (name == "set_starting_five" or name.startswith(("advance_", "draft_"))):
            save = load_save(path)
            season = (save.get("meta") or {}).get("season")
            if season != seen["season"]:
                seen["season"] = season
                seen["snaps"].append(snapshot(save))
                (out / "friends_snaps.json").write_text(json.dumps(seen["snaps"]) + "\n")
                gc.collect()
        return result

    soak.SoakRunner.action = action
    gc.disable()
    code = s2.run(argparse.Namespace(engine="stage2", seasons=args.seasons, seed=args.seed, team=args.team,
                                     checkpoint_days=31, out=str(out)))
    saves = sorted(out.rglob("*.json"), key=lambda p: p.stat().st_mtime)
    for path in reversed(saves):
        try:
            save = load_save(path)
        except Exception:  # noqa: BLE001
            continue
        if save.get("player_people"):
            seen["snaps"].append(snapshot(save))
            final = {"snaps": seen["snaps"], "events": (save.get("player_people") or {}).get("events") or [],
                     "league_log": ((save.get("player_people") or {}).get("league") or {}).get("log") or [],
                     "friends": (save.get(player_friends.STORE_KEY) or {}).get("players") or {}}
            (out / "friends_summary.json").write_text(json.dumps(final) + "\n")
            break
    return code


def analyze(paths: list[str]) -> int:
    # Friendships come from the "on" run(s) for every run, so an "off" run shows how often moves would have landed with
    # a friend anyway (the same starting league and history).
    books = [json.loads((Path(f) / "friends_summary.json").read_text())["friends"] for f in paths
             if (Path(f) / "friends_summary.json").exists()]
    shared = next((b for b in books if b), {})
    for folder in paths:
        path = Path(folder) / "friends_summary.json"
        if not path.exists():
            print(f"{folder}: no summary yet")
            continue
        data = json.loads(path.read_text())
        friends = {pid: {row["id"] for row in rows} for pid, rows in (data["friends"] or shared).items()}
        snaps = []
        for snap in data["snaps"]:   # one snapshot a season label: the final save replaces its season's first look
            if snaps and snaps[-1]["season"] == snap["season"]:
                snaps[-1] = snap
            else:
                snaps.append(snap)
        moves = star_moves = to_friend = star_to_friend = 0
        for before, after in zip(snaps, snaps[1:]):
            team_after = after["teams"]
            roster_after: dict[str, set[str]] = {}
            for pid, team in team_after.items():
                if team:
                    roster_after.setdefault(team, set()).add(pid)
            for pid, team in before["teams"].items():
                new = team_after.get(pid)
                if not team or not new or new == team:
                    continue
                moves += 1
                joined = bool(friends.get(pid, set()) & roster_after.get(new, set()))
                to_friend += joined
                if pid in before["stars"]:
                    star_moves += 1
                    star_to_friend += joined
        years = max(1, len(snaps) - 1)
        requests = [e for e in data["events"] if e.get("to") == "wants_out" and e.get("kind") in {"up", "skipped"}]
        public = [e for e in requests if e.get("public")]
        stars = [e for e in public if e.get("level") == "star"]
        named = [e for e in public if e.get("wish")]
        print(f"{folder}: {years} year(s) between snapshots ({[s['season'] for s in snaps]})")
        print(f"  players changing teams {moves / years:.1f} a year, landing with a friend {to_friend / max(1, moves):.0%}")
        print(f"  stars changing teams {star_moves / years:.1f} a year (of {len(snaps[0]['stars'])} stars), "
              f"with a friend {star_to_friend}")
        print(f"  public trade requests {len(public) / years:.1f} a year (stars {len(stars) / years:.1f}); naming teams: "
              f"{len(named)} of {len(public)} (stars {sum(1 for e in stars if e.get('wish'))} of {len(stars)})")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--out", required=True)
    r.add_argument("--friends", choices=("on", "off"), default="on")
    r.add_argument("--seed", type=int, default=20261213)
    r.add_argument("--team", default="BKN")
    r.add_argument("--seasons", type=int, default=2)
    a = sub.add_parser("analyze")
    a.add_argument("paths", nargs="+")
    args = parser.parse_args()
    return run(args) if args.cmd == "run" else analyze(args.paths)


if __name__ == "__main__":
    raise SystemExit(main())
