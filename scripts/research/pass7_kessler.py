"""PASS7 follow-up: does the trade room's minutes forecast agree with what the coach actually does after the trade?

Copies the Washington base save, forces a trade (as pass7_locker does), prints the trade room's forecast for the
stayers, then sims a few days and prints the minutes the saved plan and the games actually gave them.
    PYTHONPATH=src python scripts/research/pass7_kessler.py granted friends
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = HERE.parents[1]
import loyalty_experiments_1215 as L  # noqa: E402
import pass7_locker as P  # noqa: E402

DAYS = int(__import__("os").environ.get("DAYS", 12))


def played(path: Path, team_id: str, since: str) -> dict[str, tuple[float, int]]:
    """Average minutes per game the team's players played since a date: {player_id: (minutes, games)}."""
    from nba_gm_data.history_store import load_history_records
    from nba_gm_data.save import load_save
    save = load_save(path)
    rows = list(load_history_records(path, save, "player_game_logs", team_id=team_id)) + list(save.get("player_game_logs") or [])
    seen, totals = set(), {}
    for row in rows:
        key = (row.get("game_id"), row.get("player_id"))
        if key in seen or row.get("team_id") != team_id or str(row.get("date") or "") < since:
            continue
        seen.add(key)
        minutes, games = totals.get(row["player_id"], (0.0, 0))
        totals[row["player_id"]] = (minutes + float(row.get("minutes") or 0.0), games + 1)
    return {pid: (m / g, g) for pid, (m, g) in totals.items()}


def main(names: list[str]) -> int:
    from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
    from nba_gm_data.save import load_save, write_save
    from nba_gm_data.save_copy import copy_save
    canonical = load_app_canonical(ROOT)
    for name in names:
        spec = P.EXPERIMENTS[name]
        L.EXPERIMENTS[name] = spec
        path = P.SAVES / f"p7_k_{name}.json"
        if path.exists():
            raise SystemExit(f"remove {path.name} files first")
        copy_save(P.BASE, path)
        if spec.get("setup") == "asked_out":
            save = load_save(path)
            pid = spec["out"][0]
            save["player_people"]["ladder"][pid] = {"team_id": "team_was", "stage": "wants_out", "concern": "role", "voiced": "role",
                                                    "since": "2034-12-01", "months": 0, "public": False, "deadline": "2035-02-05"}
            write_save(path, save)
        trade = L.make_trade(canonical, path, spec)
        print(f"\n== {name}: out {trade['out']} back {trade['back']}")
        rows = [p for p in trade["forecast"]["players"] if p["team_id_after"] == "team_was" and p["team_id_before"] == "team_was"]
        for p in rows:
            print(f"   forecast {p['name']:<24} {p['minutes_before']:5.1f} -> {p['minutes_after']:5.1f}  role {p['before']['role_satisfaction']:.1f}->{p['after']['role_satisfaction']:.1f}")
        dispatch_app_action("advance_save", {"save_name": path.name, "days": DAYS, "seed": P.SEED}, root=ROOT, save_dir=P.SAVES)
        save = load_save(path)
        from nba_gm_data.app_actions import active_canonical
        names_by_id = {p["id"]: p["name"] for p in active_canonical(canonical, path)["players"]}
        override = (save.get("rotation_overrides") or {}).get("team_was") or {}
        for pid, (mpg, games) in sorted(played(path, "team_was", "2034-12-07").items(), key=lambda kv: -kv[1][0])[:11]:
            print(f"   played   {names_by_id.get(pid, pid):<24} {mpg:5.1f} min over {games} games")
        got = played(path, "team_was", "2034-12-07")
        for pid in trade["back_ids"]:
            mpg, games = got.get(pid, (0.0, 0))
            print(f"   NEWCOMER {names_by_id.get(pid, pid):<22} {mpg:5.1f} min over {games} games (team played {max((g for _m, g in got.values()), default=0)})")
        print("   saved plan after the trade:", {names_by_id.get(k, k): v for k, v in override.items()})
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
