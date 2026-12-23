from unittest import TestCase

from nba_gm_data import coach_advice, pair_fit


def game():
    # a plays first 30 min, b last 12 plus the first 6. Neither plays minutes 30 to 36.
    stints = {"a": [(0,1800)], "b": [(0,360),(2160,2880)],
              "c": [(360,2160)], "d": [(1800,2880)],
              **{p:[(0,2880)] for p in "efg"}}
    return dict(home_team_id="t",player_lines=[dict(team_id="t",player_id=k,stints=v) for k,v in stints.items()],
                score_flow=[12,3,200,-2,400,2,1750,2,2000,-2,2300,3])


class TestCoachAdvice(TestCase):
    def setUp(self):
        self.save = {"meta":{"season":"2034-35"}}
        self.rows = [dict(id=i,plan_minutes=22,assists_per_game=5,games=6) for i in "ab"]
        for i in range(6):
            pair_fit.record_game(self.save,dict(game(),game_id=str(i)))

    def test_no_double_counting(self):
        note = coach_advice.rotation_note(self.save,"t",self.rows)
        self.assertEqual(note["minutes"],[252,36])
        self.assertEqual(note["points"],[60,0])
        self.assertEqual(note["neither"],6)
        self.assertTrue(note["suggest"])

    def test_health_and_sample(self):
        for field, value in [("next_out","rest"),("plan_minutes",0),("next_minutes",0),("games",3)]:
            self.assertNotIn("ids",coach_advice.rotation_note(self.save,"t",[self.rows[0],dict(self.rows[1],**{field:value})]))
        self.save["meta"]["season"]="2035-36"
        self.assertEqual(coach_advice.rotation_note(self.save,"t",self.rows)["games"],0)

    def test_preferences(self):
        pair_fit.set_preference(self.save,"t","b","a","together")
        self.assertEqual(coach_advice.rotation_note(self.save,"t",self.rows)["mode"],"together")

    def test_missing_log(self):
        log = self.save[pair_fit.LOG_KEY]["t"]
        log[0]["p"].pop()
        self.assertEqual(coach_advice.rotation_note(self.save,"t",self.rows)["sample"],5)
        log.pop()
        self.assertNotIn("ids",coach_advice.rotation_note(self.save,"t",self.rows))
