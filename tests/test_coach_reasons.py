"""PASS81-COACH-PLAN review 4: every "why" line agrees with the change shown beside it."""
import tempfile
import unittest
from pathlib import Path

from nba_gm_data import app_actions, coach_desk, save as S
from nba_gm_data.staff import generate_staff_market

ROOT = Path(__file__).resolve().parents[1]
TEAMS = ("WAS", "MIN", "OKC")


class CoachReasonsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        canonical = app_actions.load_app_canonical(ROOT)
        cls.cases = []   # (label, rows, before, after, candidate comparison?)
        for team in TEAMS:
            with tempfile.TemporaryDirectory() as folder:
                save = S.create_league_save(ROOT, canonical, team, Path(folder) / "s.json", seed=880)
            S.ensure_league_save_defaults(save, canonical)
            team_id = save["meta"]["user_team_id"]
            active = S.canonical_with_save(canonical, save)
            names = {p["id"]: p["name"] for p in active["players"] if p.get("team_id") == team_id}
            head = S.team_head_coach(save, team_id)
            current = S.team_rotation_projection(active, save, team_id, integer=True)
            # The GM's own minutes: the coach's with the rotation's order turned about, so there is something to explain.
            used = sorted((pid for pid in current if current[pid] > 0), key=lambda pid: (-current[pid], pid))
            yours = {pid: 0 for pid in names}
            yours.update(zip(used, [current[pid] for pid in reversed(used)]))
            for coach in [head, *generate_staff_market(canonical, save, slot="head_coach")[:6]]:
                own = coach is head
                theirs = current if own else coach_desk.plan_for(active, save, team_id, coach)
                before = yours if own else current
                rows = coach_desk.reasons(active, save, team_id, coach, names, before, theirs,
                                          None if own else head)
                cls.cases.append((f"{team} {coach.get('name')}", rows, before, theirs, names))

    def test_named_changes_match_the_table(self):
        for label, rows, before, after, names in self.cases:
            change = {pid: int(round(after.get(pid, 0))) - int(round(before.get(pid, 0))) for pid in names}
            seen = []
            for row in rows:
                if row["habit"]:
                    for player in row["players"]:
                        with self.subTest(label, habit=row["habit"], player=player["name"]):
                            self.assertEqual(player["minutes"], change[player["id"]])
                            self.assertGreaterEqual(abs(player["minutes"]), coach_desk.NOTICEABLE)
                        seen.append(player["id"])
                        pid = player["id"]
                        if row["habit"] == "Keeps a short bench" and player["minutes"] > 0:
                            self.assertGreater(before.get(pid, 0), 0, f"{label}: newcomer on a short bench")
                        if row["habit"] == "Goes deep" and player["minutes"] < 0:
                            self.assertGreater(after.get(pid, 0), 0, f"{label}: dropped by a coach who goes deep")
                    continue
                pid = row["player"]["id"]
                seen.append(pid)
                way = 1 if change[pid] < 0 else -1
                with self.subTest(label, ranked=row["player"]["name"]):
                    self.assertEqual(abs(change[pid]), max(map(abs, change.values())))
                    for other in (item["id"] for item in row["others"]):
                        seen.append(other)
                        self.assertGreater((after.get(other, 0) - after.get(pid, 0)) * way, 0)
                        self.assertLessEqual((before.get(other, 0) - before.get(pid, 0)) * way, 0)
            with self.subTest(label):
                self.assertEqual(len(seen), len(set(seen)))
                self.assertLessEqual(sum(row["habit"] is None for row in rows), 1)
                self.assertLessEqual(sum(row["habit"] is not None for row in rows), 2)

    def test_both_kinds_of_line_appear(self):
        kinds = {bool(row["habit"]) for _, rows, *_ in self.cases for row in rows}
        self.assertEqual(kinds, {True, False})


if __name__ == "__main__":
    unittest.main()
