import copy
import json
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path
from unittest import mock

from nba_gm_data import app_actions, save as S, scout_calls as C
from nba_gm_data.draft import simulate_draft
from nba_gm_data.draft_scouting import clear_cache
from nba_gm_data.staff import current_staff_slot, fire_staff_from_save, hire_staff_from_save, negotiate_staff_hire
from nba_gm_data.staff_lifecycle import staff_person_id

ROOT = Path(__file__).resolve().parents[1]
HIDDEN = ("potential", "latent_tail", "ceiling", "current_ability", "lean", "weight", "hit_rate", "chance")


def keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from keys(item)


class ScoutCallsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = app_actions.load_app_canonical(ROOT)
        with tempfile.TemporaryDirectory() as folder:
            cls.save = S.create_league_save(ROOT, cls.canonical, "WAS", Path(folder) / "s.json", seed=880)
        cls.team = cls.save["meta"]["user_team_id"]
        cls.active = S.canonical_with_save(cls.canonical, cls.save)

    def lead(self, save):
        return current_staff_slot(save, self.team, "scouting_lead")

    def test_two_names_outside_the_top_ten_and_the_same_every_time(self):
        lead = self.lead(self.save)
        first = C.picks(self.active, "2027", lead, 880)
        clear_cache()
        self.assertEqual(first, C.picks(S.canonical_with_save(self.canonical, self.save), "2027", lead, 880))
        self.assertEqual(len(first), 2)
        self.assertTrue(11 <= first[0]["league_rank"] <= 30 and 31 <= first[1]["league_rank"] <= 50, first)
        self.assertTrue(all(row["reason"] and " he " not in row["reason"].lower() for row in first))
        self.assertNotEqual([p["prospect_id"] for p in first],
                            [p["prospect_id"] for p in C.picks(self.active, "2027", lead, 881)])

    def test_it_comes_on_february_1_and_stays_the_same_after(self):
        save = copy.deepcopy(self.save)
        self.assertEqual(C.make_due(self.active, save, "2027-01-31"), [])
        rows = C.make_due(self.active, save, "2027-02-09")          # however far the clock stepped
        self.assertEqual([r["made_on"] for r in rows], ["2027-02-01"] * 2)
        self.assertEqual({r["team_id"] for r in rows}, {self.team})         # only your team
        for day in ("2027-02-10", "2027-03-01", "2027-06-20"):
            self.assertEqual(C.make_due(self.active, save, day), [])

    def test_a_later_lead_calls_from_the_next_first_of_a_month_and_keeps_their_names(self):
        save = copy.deepcopy(self.save)
        C.make_due(self.active, save, "2027-02-01")
        old = copy.deepcopy(self.lead(save))
        self.lead(save).update(id="other", market_source_id="other", name="Other Lead", staff_hired_on="2027-03-10")
        self.assertEqual(C.make_due(self.active, save, "2027-03-31"), [])
        self.assertEqual([r["made_on"] for r in C.make_due(self.active, save, "2027-04-02")], ["2027-04-01"] * 2)
        back = {**old, "staff_hired_on": "2027-04-05"}           # hired back: their names are already there
        save["staff_slots"][save["staff_slots"].index(self.lead(save))] = back
        self.assertEqual(C.make_due(self.active, save, "2027-05-02"), [])
        save["scout_calls"] = []                                  # and undone: the same names again
        again = C.make_due(self.active, save, "2027-05-02")
        self.assertEqual([r["name"] for r in again], [p["name"] for p in C.picks(self.active, "2027", old, 880)])
        self.assertIsNone(C.due({"staff_hired_on": "2027-06-02"}, date(2027, 6, 20)))

    def test_an_empty_seat_makes_no_call(self):
        save = copy.deepcopy(self.save)
        fire_staff_from_save(save, self.team, "scouting_lead")
        self.assertEqual(C.make_due(self.active, save, "2027-02-01"), [])

    def test_computer_picks_and_scouting_numbers_do_not_change(self):
        save = copy.deepcopy(self.save)
        plain = simulate_draft(S.canonical_with_save(self.canonical, save), "2027", seed=880)
        called = copy.deepcopy(save)
        C.make_due(S.canonical_with_save(self.canonical, called), called, "2027-02-01")
        self.assertEqual({k: v for k, v in called.items() if k != "scout_calls"}, save)
        clear_cache()
        after = simulate_draft(S.canonical_with_save(self.canonical, called), "2027", seed=880)
        self.assertEqual(json.dumps(after["pending_draft_selections"], sort_keys=True, default=str),
                         json.dumps(plain["pending_draft_selections"], sort_keys=True, default=str))

    def test_nothing_hidden_reaches_the_screen_or_the_save(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "s.json"
            save = copy.deepcopy(self.save)
            C.make_due(self.active, save, "2027-02-01")
            self.assertFalse(set(keys(save["scout_calls"])) & set(HIDDEN))
            S.write_save(path, save)
            before = path.read_bytes()
            answer = app_actions.dispatch_save_action("scout_calls", {}, ROOT, self.canonical, path)
            self.assertEqual(path.read_bytes(), before)
        self.assertEqual(len(answer["calls"]), 2)
        self.assertFalse(set(keys(answer)) & set(HIDDEN))
        truth = {p["id"]: p for p in C.class_records(self.active, "2027")[0]}
        sent = json.dumps(answer)
        for row in answer["calls"]:
            self.assertNotIn(str(truth[row["prospect_id"]]["potential"]), sent)

    def test_the_record_follows_a_drafted_prospect(self):
        save = copy.deepcopy(self.save)
        C.make_due(self.active, save, "2027-02-01")
        S.set_save_date_phase(save, "2027-07-02")
        S.ensure_draft_processed(self.canonical, save, "2027", 880)
        rows = C.record(S.canonical_with_save(self.canonical, save), save, self.team)
        gone = [row for row in rows if "drafted" in row]
        self.assertTrue(gone, rows)
        for row in gone:
            self.assertTrue(1 <= row["drafted"]["pick"] <= 60)
            self.assertNotIn("league_now", row)
            self.assertGreater(row["now"]["overall"], 0)

    def test_the_card_table_is_this_leads_own_newest_six_with_no_verdict(self):
        save = copy.deepcopy(self.save)
        lead = self.lead(save)
        self.assertEqual(C.card(self.active, save, self.team, lead), {"rows": [], "first_call": "February 1"})
        self.assertIsNone(C.card(self.active, save, self.team, {"id": "stranger", "staff_person_id": "stranger"}))
        C.make_due(self.active, save, "2027-02-01")
        S.set_save_date_phase(save, "2027-07-02")
        S.ensure_draft_processed(self.canonical, save, "2027", 880)
        active = S.canonical_with_save(self.canonical, save)
        mine = save["scout_calls"][0]
        save["scout_calls"] += [{**mine, "prospect_id": "never-drafted", "name": "Never Drafted", "league_rank": 40},
                                *({**mine, "prospect_id": f"old-{n}", "draft_year": "2027"} for n in range(6)),
                                {**mine, "lead_id": "someone-else", "name": "Not Theirs"}]
        card = C.card(active, save, self.team, lead)
        self.assertEqual(len(card["rows"]), 6)
        self.assertNotIn("Not Theirs", [row["name"] for row in card["rows"]])
        self.assertFalse(set(keys(card)) & set(HIDDEN) | set(keys(card)) & {"right", "score", "verdict"})
        undrafted = [row for row in C.record(active, save, self.team) if row["name"] == "Never Drafted"]
        self.assertTrue(undrafted[0]["undrafted"])

    def test_the_news_line_and_the_prospect_line_are_only_for_the_named(self):
        save = copy.deepcopy(self.save)
        rows = C.make_due(self.active, save, "2027-02-01")
        save["state"]["current_date"] = "2027-02-01"
        news = C.news(save, self.team)
        self.assertEqual([p["name"] for p in news[0]["prospects"]], [row["name"] for row in rows])
        self.assertEqual(len(news), 1)
        self.assertEqual(C.news(save, "team_bos"), [])
        self.assertEqual(C.for_prospect(save, self.team, rows[1]["prospect_id"])["league_rank"], rows[1]["league_rank"])
        self.assertIsNone(C.for_prospect(save, self.team, "someone-unnamed"))
        save["state"]["current_date"] = "2027-07-01"              # the next class: last spring's calls are not news
        self.assertEqual(C.news(save, self.team), [])

    def test_the_next_call_date(self):
        self.assertEqual(C.next_call({}, date(2026, 7, 5)), date(2027, 2, 1))
        self.assertEqual(C.next_call({"staff_hired_on": "2027-03-10"}, date(2027, 3, 12)), date(2027, 4, 1))
        self.assertEqual(C.next_call({"staff_hired_on": "2027-06-02"}, date(2027, 6, 5)), date(2028, 2, 1))


class AdvancingWritesItDownTest(unittest.TestCase):
    def test_both_clocks_note_a_call_that_has_come_due(self):
        """The calendar is moved for the test, so a few days of a new save stand in for February."""
        canonical = app_actions.load_app_canonical(ROOT)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "s.json"
            save = S.create_league_save(ROOT, canonical, "WAS", path, seed=880)
            start = date.fromisoformat(save["state"]["current_date"])
            with mock.patch.object(C, "due", lambda lead, today: date(2027, 2, 1)), \
                    mock.patch.object(C, "coming_class", lambda today: 2027):
                S.advance_save(ROOT, canonical, path, to_date=(start + timedelta(days=2)).isoformat())
            rows = S.load_save(path).get("scout_calls", [])
        self.assertEqual(len(rows), 2)
        self.assertEqual({row["draft_year"] for row in rows}, {"2027"})


if __name__ == "__main__":
    unittest.main()
