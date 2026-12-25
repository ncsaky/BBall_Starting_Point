"""PASS16 key test: after a move made through the game's own writers, everything the block said you can no longer do
is refused, and everything you could do before that it did not name still works."""
from __future__ import annotations

import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from nba_gm_data import cap_consequences as cc, cap_ledger, sign_and_trade
from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.cap_rules import cap_lines_for_season
from nba_gm_data.contract_ai import apply_contract_to_save
from nba_gm_data.play import create_league_save, manual_save_pool_signing, signing_cap_check
from nba_gm_data.save import add_re_signing_right, canonical_with_save, load_save, write_save
from nba_gm_data.transactions import apply_trade_to_state, default_transaction_model_config, evaluate_trade, \
    salary_matching_issue, team_current_salary_total

ROOT = Path(__file__).resolve().parents[1]
TEAM, OTHER, THIRD = "GSW", "BOS", "MIA"
M = 1_000_000


class CapConsequenceTests(unittest.TestCase):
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
        self.save = deepcopy(self.fresh)
        self.team = str(self.save["meta"]["user_team_id"])
        self.season = cap_ledger.cap_year(self.save)
        self.lines = cap_lines_for_season(self.season)
        active = canonical_with_save(self.canonical, self.save)
        ids = {t["abbrev"]: t["id"] for t in active["teams"]}
        self.other, self.third = ids[OTHER], ids[THIRD]
        paid = lambda team: sorted((p["id"] for p in active["players"] if p.get("team_id") == team and self.salary(active, p["id"]) > 0),
                                   key=lambda pid: -self.salary(active, pid))
        self.mine, self.theirs = paid(self.team), paid(self.other)

    # ---------------------------------------------------------------- placing the team
    def salary(self, active, pid):
        contract = next((c for c in active.get("contracts", []) if c.get("player_id") == pid), None) or {}
        row = next((r for r in contract.get("seasons", []) if r.get("season") == self.season), None)
        return float((row or {}).get("salary") or 0.0)

    def set_salary(self, pid, team, amount):
        self.save.setdefault("contract_overrides", {})[pid] = {
            "team_id": team, "signed_season": "2025-26",
            "seasons": [{"season": self.season, "salary": int(amount), "guaranteed_salary": int(amount)}]}

    def pay(self, save=None):
        save = save or self.save
        active = canonical_with_save(self.canonical, save)
        return cap_ledger.team_payroll(active, save, self.team, self.season, today=cc._today(save))

    def place(self, target):
        """Put the team's apron payroll at ``target`` by re-pricing one deep player (not one of the probe players)."""
        pid = self.mine[2]
        for _ in range(3):
            active = canonical_with_save(self.canonical, self.save)
            self.set_salary(pid, self.team, self.salary(active, pid) + target - self.pay()["apron_payroll"])
        self.assertAlmostEqual(target, self.pay()["apron_payroll"], delta=2)

    def probes(self):
        """The players the refusal checks use: a swap of $4M for theirs, and a free agent nobody is signing."""
        self.out, self.back = self.mine[0], self.theirs[0]
        self.set_salary(self.out, self.team, 4 * M)
        self.second_out = self.mine[1]
        self.set_salary(self.second_out, self.team, 4 * M)
        self.free = sorted(self.save.get("free_agent_player_ids") or [])

    # ---------------------------------------------------------------- what the game itself says
    def works(self, save, key):
        """Does the game's own rule still allow this? (``key``: one of cap_consequences' abilities.)"""
        active = canonical_with_save(self.canonical, save)
        player = next(p for p in active["players"] if p["id"] == self.spare)
        if key in cc.EXCEPTIONS:
            rookie = {"id": "a_rookie", "name": "A Rookie", "draft_year": int(self.season[:4])}
            small = cap_ledger.minimum_salary(self.season, 0) + 200_000
            return signing_cap_check(active, save, TEAM, small / M, player=rookie, years=1, route=key)["ok"]
        if key == "sign_and_trade":
            terms = sign_and_trade.quote(active, save, player, self.third, self.team, 5 * M, 3, outgoing_ids=[self.out])
            return not any("over the first apron" in p and "can't receive" in p for p in terms["problems"])
        current = self.salary(active, self.out)
        sends = [self.out]
        if key == "combine":   # two $4M players for one $8M player: the same money, but only by adding them up
            sends = [self.out, self.second_out]
        # "add salary": $0.3M more than goes out. "big return": $10.1M for $4M (just past 125% plus $5M, small enough
        # that a hard cap with room left is not what refuses it).
        coming = current + 300_000 if key == "add_salary" else current * 1.25 + 5 * M + 100_000
        if key == "combine":
            coming = current + self.salary(active, self.second_out)
        other = dict(save.get("contract_overrides") or {})
        other[self.back] = {"team_id": self.other, "signed_season": "2025-26",
                            "seasons": [{"season": self.season, "salary": int(coming), "guaranteed_salary": int(coming)}]}
        swapped = canonical_with_save(self.canonical, {**deepcopy(save), "contract_overrides": other})
        issue = salary_matching_issue(swapped, {"from_team_id": self.team, "to_team_id": self.other,
                                                "from_assets": [{"kind": "player", "id": x} for x in sends],
                                                "to_assets": [{"kind": "player", "id": self.back}]},
                                      default_transaction_model_config())
        self.last_issue = issue
        return not (issue and self.team_abbrev_in(issue))

    @staticmethod
    def team_abbrev_in(issue):
        return issue.startswith(TEAM)

    def check(self, note, before, after_save):
        """Named: refused now. Not named but allowed before: still allowed."""
        season, today = self.season, cc._today(after_save)
        active = canonical_with_save(self.canonical, after_save)
        after = cc.standing(active, after_save, self.team, season, today)
        lost = {key for key, could in before["can"].items() if could and not after["can"][key]}
        said = " ".join([*(note or {}).get("lines", []), *(note or {}).get("more", [])])
        words = {"add_salary": "add salary in a trade", "big_return": "take back more than",
                 "non_taxpayer_mle": "mid-level", "taxpayer_mle": "mid-level", "bi_annual": "bi-annual",
                 "sign_and_trade": "sign-and-trade", "combine": "combine salaries"}
        for key, could in before["can"].items():
            if not could:
                continue
            if key == "big_return" and "add_salary" in lost:
                continue   # no salary can be added at all: said once, the stronger way
            self.assertEqual(key not in lost, self.works(after_save, key), f"{key} (note: {said}) {getattr(self, 'last_issue', None)}")
            if key in lost:
                self.assertIn(words[key], said, key)
        return lost, said

    def asked(self, action, payload):
        """The note as the screen gets it, from the game's own check."""
        write_save(self.path, self.save)
        return dispatch_app_action(action, {"save_path": self.path, "team": TEAM, **payload}, root=ROOT,
                                   save_dir=self.path.parent, canonical=self.canonical)

    # ---------------------------------------------------------------- the moves
    def sign(self, route, aav, apron):
        self.probes()
        self.place(apron)
        write_save(self.path, self.save)
        signed_id, self.spare = self.free[0], self.free[1]
        save = load_save(self.path)
        active = canonical_with_save(self.canonical, save)
        before = cc.standing(active, save, self.team, self.season, cc._today(save))
        quote = dispatch_app_action("free_agent_offer_quote", {"save_path": self.path, "team": TEAM, "player_id": signed_id,
                                    "years": 1, "aav_millions": aav / M, "route": route}, root=ROOT,
                                    save_dir=self.path.parent, canonical=self.canonical)["quote"]
        self.assertTrue(quote["ok"], quote["message"])
        player = next(p for p in active["players"] if p["id"] == signed_id)
        offer = manual_save_pool_signing(active, self.path, player, TEAM, 1, aav / M, 1, route=route, talks_agreed=True)
        self.assertTrue(offer["accepted"], offer)
        applied = apply_contract_to_save(self.path, offer["negotiation"]["id"], date=cc._today(save))
        self.assertEqual("applied", applied["status"], applied)
        return quote["cap_note"], before, load_save(self.path)

    def test_the_full_mid_level_hard_caps_at_the_first_apron(self):
        note, before, after = self.sign("non_taxpayer_mle", 13 * M, self.lines["first_apron"] - 16 * M)
        lost, said = self.check(note, before, after)
        self.assertIn("Hard cap at the first apron", said)
        left = float(self.pay(after)["hard_cap"]["amount"]) - self.pay(after)["apron_payroll"]
        self.assertIn(f"${left / M:.1f}M left under it", said)
        active = canonical_with_save(self.canonical, after)
        player = next(p for p in active["players"] if p["id"] == self.spare)
        over = signing_cap_check(active, after, TEAM, (left + M) / M, player=player, years=1, route="non_taxpayer_mle")
        self.assertFalse(over["ok"])
        self.assertTrue(signing_cap_check(active, after, TEAM, cap_ledger.minimum_salary(self.season, cap_ledger.years_of_service(
            player, self.season)) / M, player=player, years=1, route="minimum")["ok"], "a minimum deal still works")

    def test_the_bi_annual(self):
        note, before, after = self.sign("bi_annual", 4 * M, self.lines["first_apron"] - 6 * M)
        _lost, said = self.check(note, before, after)
        self.assertIn("Hard cap at the first apron", said)

    def test_the_taxpayer_mid_level_hard_caps_at_the_second_apron(self):
        note, before, after = self.sign("taxpayer_mle", 5 * M, self.lines["second_apron"] - 7 * M)
        _lost, said = self.check(note, before, after)
        self.assertIn("Hard cap at the second apron", said)

    def test_a_sign_and_trade_received(self):
        self.probes()
        self.set_salary(self.mine[1], self.team, 6 * M)   # what goes back to the sending team
        self.place(self.lines["first_apron"] - 12 * M)
        active = canonical_with_save(self.canonical, self.save)
        pid, self.spare = self.free[0], self.free[1]
        for player_id in (pid, self.spare):
            add_re_signing_right(self.save, str(self.save["meta"]["season"]), player_id, self.third)
        self.save["state"].update(phase="preseason", current_date="2026-10-01")
        active = canonical_with_save(self.canonical, self.save)
        before = cc.standing(active, self.save, self.team, self.season, "2026-10-01")
        player = next(p for p in active["players"] if p["id"] == pid)
        terms = sign_and_trade.quote(active, self.save, player, self.third, self.team, 8 * M, 3, outgoing_ids=[self.mine[1]])
        self.assertTrue(terms["ok"], terms["problems"])
        note = cc.for_sign_and_trade(active, self.save, self.team, terms)
        shown = self.asked("sign_and_trade_quote", {"player_id": pid, "sender": self.third, "salary_millions": 8,
                                                    "years": 3, "outgoing_ids": [self.mine[1]]})
        self.assertEqual(note, shown["terms"]["cap_note"])
        after = deepcopy(self.save)
        sign_and_trade.execute(active, after, terms, when="2026-10-01", by="user")
        _lost, said = self.check(note, before, after)
        self.assertIn("Hard cap at the first apron", said)

    # ---------------------------------------------------------------- PASS18: the second apron in a sign-and-trade
    def sign_and_trade_terms(self, sender_apron, back):
        """MIA re-signs its own free agent for $8M and sends him here for ``back``: salaries, in millions."""
        self.probes()
        pid = self.free[0]
        add_re_signing_right(self.save, str(self.save["meta"]["season"]), pid, self.third)
        self.save["state"].update(phase="preseason", current_date="2026-10-01")
        sent = self.mine[1:1 + len(back)]
        for player_id, amount in zip(sent, back):
            self.set_salary(player_id, self.team, amount * M)
        if sender_apron:
            active = canonical_with_save(self.canonical, self.save)
            deep = max((p["id"] for p in active["players"] if p.get("team_id") == self.third), key=lambda x: self.salary(active, x))
            now = cap_ledger.team_payroll(active, self.save, self.third, self.season, today="2026-10-01")["apron_payroll"]
            self.set_salary(deep, self.third, self.salary(active, deep) + sender_apron - now)
        active = canonical_with_save(self.canonical, self.save)
        player = next(p for p in active["players"] if p["id"] == pid)
        return active, sign_and_trade.quote(active, self.save, player, self.third, self.team, 8 * M, 3, outgoing_ids=sent)

    def test_a_sender_over_the_second_apron_takes_back_no_more_than_it_sends(self):
        refused = lambda terms: any("over the second apron" in p for p in terms["problems"])
        over = self.lines["second_apron"] + 3 * M
        self.assertTrue(refused(self.sign_and_trade_terms(over, [12])[1]))
        self.setUp()
        _active, terms = self.sign_and_trade_terms(over, [4])
        self.assertFalse(refused(terms), terms["problems"])   # $4M back is within what he counts going out
        self.assertGreaterEqual(terms["outgoing_salary"] + 250_000, terms["back_salary"])

    def test_combining_salaries_inside_a_sign_and_trade_leaves_the_tighter_hard_cap(self):
        active, terms = self.sign_and_trade_terms(0, [4, 4])   # two $4M players for one $8M signing
        self.assertTrue(terms["ok"], terms["problems"])
        sign_and_trade.execute(active, self.save, terms, when="2026-10-01", by="user")
        cap = cap_ledger.team_year(self.save, self.team, self.season)["hard_cap"]
        self.assertEqual("first_apron", cap["level"])   # stricter than the second-apron cap combining would set

    def trade(self, apron, out_salary, in_salary):
        self.probes()
        self.spare = self.free[0]
        # The other team is run by a person too, so the computer's own roster judgment does not refuse the test trade.
        self.save["meta"]["human_team_ids"] = [self.team, self.other]
        sent, got = self.mine[1], self.theirs[1]
        self.set_salary(sent, self.team, out_salary)
        self.set_salary(got, self.other, in_salary)
        self.place(apron)
        active = canonical_with_save(self.canonical, self.save)
        before = cc.standing(active, self.save, self.team, self.season, cc._today(self.save))
        candidate = evaluate_trade(active, TEAM, OTHER, [{"kind": "player", "id": sent}], [{"kind": "player", "id": got}],
                                   date=cc._today(self.save))
        note = cc.for_trade(active, self.save, self.team, candidate)
        shown = self.asked("evaluate_trade", {"from_team": TEAM, "to_team": OTHER, "from_assets": [{"kind": "player", "id": sent}],
                                              "to_assets": [{"kind": "player", "id": got}]})
        self.assertEqual(note, shown.get("cap_note"))
        after = deepcopy(self.save)
        candidate["offer_context"] = {"status": "user_override_pending_apply", "created_by_user": True,
                                      "override_team_id": self.team}
        after.setdefault("pending_trade_proposals", []).append(candidate)
        result = apply_trade_to_state(after, candidate["proposal"]["id"], date=cc._today(self.save), canonical=self.canonical)
        self.assertEqual("applied", result["status"], result)
        return note, before, after

    def test_taking_back_salary_over_the_tax_line(self):
        note, before, after = self.trade(self.lines["tax_line"] - 7 * M, 20 * M, 28 * M)
        lost, said = self.check(note, before, after)
        self.assertIn("big_return", lost)
        self.assertIn("Tax bill", said)
        self.assertNotIn("tax share", said)

    def test_crossing_the_first_apron(self):
        note, before, after = self.trade(self.lines["first_apron"] - 2 * M, 20 * M, 24 * M)
        lost, _said = self.check(note, before, after)
        self.assertIn("sign_and_trade", lost)
        self.assertIn("bi_annual", lost)

    def test_crossing_the_second_apron(self):
        note, before, after = self.trade(self.lines["second_apron"] - 260_000, 20 * M, 20 * M + 200_000)
        lost, _said = self.check(note, before, after)
        self.assertIn("add_salary", lost)

    def test_using_cap_room_says_the_room_mid_level_takes_its_place(self):
        had = {"can": {"non_taxpayer_mle": True, "taxpayer_mle": False, "bi_annual": False, "room_mle": False}}
        has = {"can": {"non_taxpayer_mle": False, "taxpayer_mle": False, "bi_annual": False, "room_mle": True}}
        self.assertEqual(["use the mid-level (the room mid-level takes its place)"], cc._lost(had, has))

    def test_silence_when_nothing_changes(self):
        note, _before, _after = self.trade(self.lines["salary_cap"] - 40 * M, 10 * M, 10 * M)
        self.assertIsNone(note)


if __name__ == "__main__":
    unittest.main()
