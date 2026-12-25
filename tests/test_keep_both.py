"""Pass 11: the Payroll window's "keep both" sketch. Its tax and apron figures are the game's own for those exact deals."""
from __future__ import annotations

import json
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from nba_gm_data import keep_both
from nba_gm_data import cap_ledger
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.contract_ai import apply_contract_to_save
from nba_gm_data.play import create_league_save, manual_save_pool_signing
from nba_gm_data.save import add_re_signing_right, canonical_with_save, load_save, write_save
from nba_gm_data.trade_tax import record_season_payrolls

ROOT = Path(__file__).resolve().parents[1]
TEAM = "GSW"


class KeepBothTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "save.json"
            create_league_save(ROOT, cls.canonical, TEAM, path, seed=23)
            cls.fresh = load_save(path)

    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "save.json"
        self.team_id = str(self.fresh["meta"]["user_team_id"])

    def call(self, action, **payload):
        return dispatch_app_action(action, {"save_path": self.path, "team": TEAM, **payload}, root=ROOT,
                                   save_dir=self.path.parent, canonical=self.canonical)

    def sketch(self, picks=()):
        return self.call("payroll_room", kind="keep", picks=list(picks))

    def charged(self, season):
        """(tax bill, apron payroll) in millions, by the game's own end-of-season charge and ledger."""
        save = load_save(self.path)
        later = {**deepcopy(save), "meta": {**save["meta"], "season": season}, "team_payroll_history":
                 {k: v for k, v in (save.get("team_payroll_history") or {}).items() if k != season}}
        record_season_payrolls(later, self.canonical)
        bill = later["luxury_tax_payouts"][season]["teams"][self.team_id]["tax_bill"]
        apron = cap_ledger.team_payroll(canonical_with_save(self.canonical, save), save, self.team_id, season)["apron_payroll"]
        return round(bill / 1e6, 2), round(apron / 1e6, 2)

    def assert_matches(self, sketch):
        self.assertTrue(sketch["seasons"])
        for row in sketch["seasons"]:
            bill, apron = self.charged(row["season"])
            self.assertAlmostEqual(row["tax_bill_millions"], bill, delta=0.02, msg=row["season"])
            self.assertAlmostEqual(row["apron_payroll_millions"], apron, delta=0.02, msg=row["season"])

    def test_a_price_is_the_talks_range_and_never_the_number(self):
        write_save(self.path, deepcopy(self.fresh))
        rows = self.sketch()["players"]
        room = {str(c["player_id"]): c for c in self.call("extension_room")["candidates"]}
        talked = 0
        for row in rows:
            self.assertLessEqual(row["low_millions"], row["price_millions"], row["name"])
            self.assertLessEqual(row["price_millions"], row["high_millions"], row["name"])
            self.assertAlmostEqual(row["price_millions"], (row["low_millions"] + row["high_millions"]) / 2, delta=0.06)
            if row["capped"]:   # held at the most the rules allow: one figure, and it is that limit
                self.assertEqual({row["low_millions"], row["high_millions"]}, {round(row["max_millions"], 1)}, row["name"])
            self.assertNotIn("position", [k for k in row if k != "position"])
            self.assertFalse({"expected_millions", "market_millions", "range_position", "numbers"} & set(row))
            candidate = room.get(str(row["player_id"]))
            if (candidate and candidate.get("eligible") and not candidate.get("waits_for_free_agency") and not talked
                    and not row["capped"]):
                view = self.call("contract_talks_room", player_id=row["player_id"])
                shown = view["talks"] if "talks" in view else view
                self.assertIn(str(row["low_millions"]), json.dumps(shown), row["name"])
                self.assertIn(str(row["high_millions"]), json.dumps(shown), row["name"])
                talked += 1
        self.assertTrue(talked, "no player on this career will talk today")

    def test_extensions_signed_for_real_cost_what_the_sketch_said(self):
        write_save(self.path, deepcopy(self.fresh))
        before = load_save(self.path)
        rows = self.sketch()["players"]
        self.assertTrue(rows)
        self.assertTrue(all(row["years"] and row["price_millions"] > 0 for row in rows))
        self.assertEqual(load_save(self.path), before, "a sketch writes nothing")
        room = self.call("extension_room")
        open_ids = {str(c["player_id"]) for c in room["candidates"]
                    if c.get("eligible") and not c.get("waits_for_free_agency")}
        picks = []
        for row in [r for r in rows if r["player_id"] in open_ids][:2]:
            candidate = next(c for c in room["candidates"] if str(c["player_id"]) == row["player_id"])
            most = float(candidate["max_aav_by_path"]["flat"]["2"])
            picks.append({"player_id": row["player_id"], "aav": round(most - 0.1, 1), "years": 2})
        self.assertEqual(len(picks), 2)
        sketch = self.sketch(picks)
        self.assertEqual([d["route_text"] for d in sketch["deals"]], ["Extension now"] * 2)
        for pick in picks:
            done = self.call("submit_extension_offer", player_id=pick["player_id"], years=pick["years"],
                             aav_millions=pick["aav"], salary_path="flat")
            self.assertEqual(done.get("status"), "applied", done.get("reason"))
        self.assert_matches(sketch)
        self.assertTrue(any(row["tax_bill_millions"] > 0 and "tax_line" in row["over"] for row in sketch["seasons"]))

    def test_a_deal_ending_next_season_keeps_this_next_season_s_salary(self):
        # A sketched re-signing after next season must not take the year still to run out of the payroll.
        write_save(self.path, deepcopy(self.fresh))
        rows = self.sketch()["players"]
        now = next(r for r in rows if r["start"] == "2027-28")
        alone = self.sketch([{"player_id": now["player_id"], "aav": now["price_millions"]}])
        both = None
        for later in (r for r in rows if r["start"] == "2028-29"):
            both = self.sketch([{"player_id": now["player_id"], "aav": now["price_millions"]},
                                {"player_id": later["player_id"], "aav": later["price_millions"]}])
            if any(d["ok"] and d["route_text"].startswith("Re-signing next summer") and d["player_id"] == later["player_id"]
                   for d in both["deals"]):
                break
        else:
            self.fail("no next-season deal was planned as a re-signing")
        first = lambda sketch: next(row["payroll_millions"] for row in sketch["seasons"] if row["season"] == "2027-28")
        self.assertAlmostEqual(first(both), first(alone), delta=0.02)

    def test_each_ticked_row_says_what_letting_him_go_would_save(self):
        write_save(self.path, deepcopy(self.fresh))
        rows = self.sketch()["players"]
        first, second = [r for r in rows if r["start"] == "2027-28"][:2]
        picks = [{"player_id": r["player_id"], "aav": r["price_millions"]} for r in (first, second)]
        both, without = self.sketch(picks), self.sketch(picks[1:])
        total = lambda sketch: next(row["payroll_millions"] + row["tax_bill_millions"]
                                    for row in sketch["seasons"] if row["season"] == "2027-28")
        deal = next(d for d in both["deals"] if d["player_id"] == first["player_id"])
        self.assertTrue(deal["ok"], deal["reason"])
        self.assertAlmostEqual(total(both) - total(without), deal["cost_millions"], delta=0.03)
        self.assertEqual(both["stamp"], without["stamp"])
        self.assertIn("low_millions", first)

    def test_a_refusal_is_said_in_a_few_words(self):
        self.assertEqual("most you can pay $7.1M", keep_both.short_reason(
            "He can't extend now. Can't pay him with Bird rights: Above his Non-Bird limit ($7.1M)."))
        self.assertEqual("can't extend yet", keep_both.short_reason("He can't extend now, and his deal runs through 2028-29."))

    def test_re_signings_in_june_cost_what_the_sketch_said(self):
        save = deepcopy(self.fresh)
        save["state"] = {"current_date": "2027-06-20", "phase": "re_signing", "legal_actions": ["advance"]}
        active = canonical_with_save(self.canonical, save)
        expiring = [pid for pid, seasons in cap_ledger.team_contracts(active, save, self.team_id)
                    if max((r["season"] for r in seasons if r.get("salary")), default="") == "2026-27"]
        for pid in expiring:
            add_re_signing_right(save, "2026-27", pid, self.team_id)
            save.setdefault("roster_overrides", {})[pid] = None
            save["free_agent_player_ids"] = sorted({*(save.get("free_agent_player_ids") or []), pid})
        write_save(self.path, save)
        rows = [r for r in self.sketch()["players"] if r["free_agent"]]
        self.assertGreaterEqual(len(rows), 3, "this summer's own free agents are listed")
        picks = [{"player_id": r["player_id"], "aav": min(r["max_millions"], 40.0), "years": 2} for r in rows]
        sketch = self.sketch(picks)
        signed = [d for d in sketch["deals"] if d["ok"]]
        self.assertGreaterEqual(len(signed), 2, [d["reason"] for d in sketch["deals"]])
        for deal in signed:
            save = load_save(self.path)
            active = canonical_with_save(self.canonical, save)
            player = next(p for p in active["players"] if p["id"] == deal["player_id"])
            offer = manual_save_pool_signing(active, self.path, player, TEAM, deal["years"], deal["aav_millions"], 5,
                                             raise_rate=0.0, salary_path="flat", talks_agreed=True)
            self.assertTrue(offer["accepted"], offer["decision"])
            applied = apply_contract_to_save(self.path, offer["negotiation"]["id"], date="2027-06-20")
            self.assertEqual(applied["status"], "applied", applied.get("notes"))
        self.assert_matches(sketch)
        self.assertTrue(any(row["over"] for row in sketch["seasons"]), "the case crosses a line")


if __name__ == "__main__":
    unittest.main()
