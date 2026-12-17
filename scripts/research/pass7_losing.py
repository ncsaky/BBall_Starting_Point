"""PASS7 follow-up: a losing team. Continues the finished hands-off copy another DAYS days and prints, for the league's
worst teams, how the numbers and the complaints moved (a losing room should be unhappy, not a flat floor, and should
recover when it wins). PYTHONPATH=src python scripts/research/pass7_losing.py p7_h_new.json p7_h_more.json [days]"""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
SAVES = ROOT / "output/pass7/saves"
from nba_gm_data.app_actions import active_canonical, dispatch_app_action, load_app_canonical
from nba_gm_data.player_people import mood_score
from nba_gm_data.save import ensure_league_save_defaults, load_save, locker_team_view
from nba_gm_data.save_copy import copy_save


def table(canonical, path, label, ids=None):
    save = ensure_league_save_defaults(load_save(path), canonical)
    active = active_canonical(canonical, path)
    ladder = ((save.get("player_people") or {}).get("ladder") or {})
    rows = []
    for team in active["teams"]:
        tid = team["id"]
        rec = (save.get("team_records") or {}).get(tid) or {}
        w, l = rec.get("wins", 0), rec.get("losses", 0)
        mates = [p for p in active["players"] if p.get("team_id") == tid]
        moods = [mood_score(save, p["id"]) for p in mates]
        stages = {}
        for p in mates:
            st = (ladder.get(p["id"]) or {}).get("stage") or "content"
            stages[st] = stages.get(st, 0) + 1
        view = locker_team_view(active, save, tid)
        rows.append((w / max(1, w + l), tid, team.get("abbrev"), w, l, view.get("overall"), sum(moods) / max(1, len(moods)),
                     min(moods) if moods else 0, stages))
    rows.sort()
    print(f"-- {label} ({(save.get('state') or {}).get('current_date')}): worst teams (shown team morale, mean player mood, lowest mood, stages)")
    for r in (rows if ids is None else [x for x in rows if x[1] in ids])[:5]:
        print(f"   {r[2]:<4} {r[3]}-{r[4]:<3} team {r[5]:5.1f}  mood {r[6]:5.1f}  lowest {r[7]:3.0f}  {r[8]}")
    return [r[1] for r in rows[:5]]


def main(src, dst, days):
    canonical = load_app_canonical(ROOT)
    worst = table(canonical, SAVES / src, "before")
    path = SAVES / dst
    if not path.exists():
        copy_save(SAVES / src, path)
    for _ in range(4):      # a stop at the trade deadline or a draft is carried on from
        result = dispatch_app_action("advance_save", {"save_name": path.name, "days": int(days), "seed": 4242, "trade_deadline_confirmed": "2035-02-05"}, root=ROOT, save_dir=SAVES)
        print("sim:", result.get("status"), (result.get("result") or {}).get("through_date"))
        if result.get("status") == "advanced":
            break
    table(canonical, path, "after", set(worst))
    table(canonical, path, "after (the league's worst now)")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 45)
