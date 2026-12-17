"""PASS7-LOCKER-ROOM: for a finished hands-off copy, the best and worst teams: record, stored and shown team morale, and
how many of their players read 95+ or under 35. Usage: PYTHONPATH=<src> python pass7_teams.py <save name>"""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
from nba_gm_data.app_actions import active_canonical, load_app_canonical
from nba_gm_data.player_people import mood_score
from nba_gm_data.save import ensure_league_save_defaults, load_save
try:
    from nba_gm_data.save import locker_team_view
except ImportError:      # the code before this pass: the stored number is what the screen showed
    def locker_team_view(active, save, tid):
        return (save.get('team_morale') or {}).get(tid, {})
path = ROOT / "output/pass7/saves" / sys.argv[1]
canonical = load_app_canonical(ROOT)
save = ensure_league_save_defaults(load_save(path), canonical)
active = active_canonical(canonical, path)
rows = []
for team in active["teams"]:
    tid = team["id"]
    rec = (save.get("team_records") or {}).get(tid) or {}
    w, l = rec.get("wins", 0), rec.get("losses", 0)
    moods = [mood_score(save, p["id"]) for p in active["players"] if p.get("team_id") == tid]
    view = locker_team_view(active, save, tid)
    rows.append((w / max(1, w + l), team.get("abbrev"), w, l, (save.get("team_morale") or {}).get(tid, {}).get("overall"), view.get("overall"),
                 sum(1 for m in moods if m >= 95), sum(1 for m in moods if m < 35), sum(moods) / max(1, len(moods))))
rows.sort(reverse=True)
print("team  W-L     stored  shown  players95+  players<35  avg mood")
for r in rows[:4] + rows[-4:]:
    print(f"{r[1]:<5} {r[2]}-{r[3]:<4} {r[4]:>6.1f} {r[5]:>6.1f} {r[6]:>6} {r[7]:>10} {r[8]:>9.1f}")
