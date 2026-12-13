"""FIT-1213 end-to-end check through the real game (not the test harness).

One throwaway Lakers career runs hands-off through the 2026 offseason to opening night. That save is copied
twice with the game's own backup/restore code: copy A keeps the coach's own call for Doncic and Reaves, copy B
gets "Stagger" through the same app action the minutes chart uses. Both copies then play the same weeks of the
regular season, and the shared minutes are read back from the box scores' stint logs.

    PYTHONPATH=src python scripts/research/fit_e2e_1213.py --out output/fit-1213/e2e --to 2026-12-10
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
os.environ.setdefault("NBA_GM_HEADLESS", "1")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="output/fit-1213/e2e")
    parser.add_argument("--to", default="2026-12-10")
    parser.add_argument("--seed", type=int, default=1213)
    parser.add_argument("--team", default="LAL")
    parser.add_argument("--a", default="Luka")
    parser.add_argument("--b", default="Reaves")
    parser.add_argument("--modes", default="together,stagger")
    args = parser.parse_args()

    import ten_season_soak as soak
    from overnight_market_health import marker, select_action
    from nba_gm_data import save as save_module
    from nba_gm_data.save import canonical_with_save
    from nba_gm_data.save_recovery import create_export, restore_export
    from nba_gm_data import pair_fit

    save_module.lottery_seed = lambda seed=None: int(seed) if seed is not None else 20270622
    soak.markdown_report = lambda payload: "(fit e2e)\n"
    out = (ROOT / args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    runner = soak.SoakRunner(argparse.Namespace(root=str(ROOT), output_dir=str(out), seed=args.seed, team=args.team,
                                                save_name="fit_e2e_base", checkpoint_days=31, resume=False, seasons=1))
    started = time.monotonic()
    runner.create()
    steps = 0
    while True:
        runner.resolve_user_staff_retention()
        runner.resolve_user_roster_cutdown()
        before = runner.load()
        if before["state"]["phase"] == "regular_season":
            break
        action, payload = select_action(before, "2026-10-21")
        payload = {**payload, "seed": args.seed}
        if "team" in payload:
            payload["team"] = args.team
        runner.action(action, save_path=runner.payload["save_path"], **payload)
        after = runner.load()
        print(f"  {before['state']['phase']:15s} {action:20s} {before['state']['current_date']} -> "
              f"{after['state']['current_date']}  {time.monotonic() - started:6.0f}s", flush=True)
        if marker(before) == marker(after):
            raise RuntimeError(f"No progress: {action} {payload} at {before['state']}")
        steps += 1
        if steps > 80:
            raise RuntimeError("Offseason did not finish in 80 steps")

    base = runner.load()
    team_id = base["meta"]["user_team_id"]
    active = canonical_with_save(runner.canonical, base)
    roster = [p for p in active["players"] if p.get("team_id") == team_id]

    def find(fragment: str) -> dict:
        hits = [p for p in roster if fragment.lower() in str(p.get("name", "")).lower()]
        if len(hits) != 1:
            raise SystemExit(f"{fragment!r} matches {[p.get('name') for p in hits]} on {team_id}")
        return hits[0]

    star_a, star_b = find(args.a), find(args.b)
    archive = create_export(runner.payload["save_path"])
    paths = {}
    modes = [m for m in args.modes.split(",") if m]
    for arm in ("coach", *modes):
        path = runner.save_dir / f"fit_e2e_{arm}.json"
        restore_export(path, archive, replace=True)
        paths[arm] = path
    for mode in modes:
        result = runner.action("set_pair_preference", save_path=str(paths[mode]), player_id=star_a["id"],
                               partner_id=star_b["id"], mode=mode)
        print(f"choice set: {result.get('status')} on {paths[mode].name}", flush=True)

    report = {"team": team_id, "pair": [star_a["name"], star_b["name"]], "modes": modes,
              "opening_date": base["state"]["current_date"], "to": args.to, "arms": {}}
    for arm, path in paths.items():
        t0 = time.monotonic()
        runner.action("advance_save", save_path=str(path), to_date=args.to, checkpoint_days=31, seed=args.seed)
        seconds = time.monotonic() - t0
        save = soak.ensure_league_save_defaults(soak.load_save(path), runner.canonical)
        seen = pair_fit.observed(save, team_id, [star_a["id"], star_b["id"]])
        key = pair_fit.pair_key(star_a["id"], star_b["id"])
        row = (seen.get("pairs") or {}).get(key) or {}
        from nba_gm_data.history_store import load_history_records
        minutes = {}
        for pid in (star_a["id"], star_b["id"]):
            logs = [*load_history_records(path, save, "player_game_logs", player_id=pid), *[
                r for r in save.get("player_game_logs", []) if r.get("player_id") == pid]]
            seen_ids = set()
            for r in logs:
                if r.get("game_id") in seen_ids or str(r.get("date") or r.get("game_date") or "") < base["state"]["current_date"]:
                    continue
                seen_ids.add(r.get("game_id"))
                minutes.setdefault(pid, []).append(float(r.get("minutes") or 0.0))
        games = seen.get("games")
        report["arms"][arm] = {
            "seconds": round(seconds, 1), "games": games, "tracked_games": seen.get("games"),
            "pair": row, "choice": (save.get(pair_fit.STORE_KEY) or {}).get(team_id),
            "minutes_per_game": {pid: round(sum(v) / len(v), 1) for pid, v in minutes.items() if v},
            "games_played": {pid: sum(1 for m in v if m > 0) for pid, v in minutes.items()},
        }
        if row.get("games"):
            row["season_per_game"] = round(row["minutes"] / row["games"], 1)
        print(f"{arm:8s} {games} games in {seconds:.0f}s  shared {row.get('season_per_game')} min/game over "
              f"{row.get('games')} games  minutes {report['arms'][arm]['minutes_per_game']}", flush=True)
    (out / "e2e.json").write_text(json.dumps(report, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {out / 'e2e.json'} in {time.monotonic() - started:.0f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
