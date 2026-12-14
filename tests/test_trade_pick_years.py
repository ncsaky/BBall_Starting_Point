"""Find pick years (PASS2-1213): the joint walk against brute force, and the Washington case on the Feb 5 2031
fixture (two seconds to each of two teams, Milwaukee says no) against a brute-force whole-deal check of every
allocation."""
from __future__ import annotations

import itertools
import os
import random
import sys
import unittest
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from nba_gm_data.trade_pick_years import joint_allocations  # noqa: E402

# Headless while this module's tests run (no previous-save backup when the fixture is read), then as it was: set at
# import, it leaked into every later test in the same process (the day clock's sim then got no home screen).
_HEADLESS_WAS: list[str | None] = []


def setUpModule() -> None:
    _HEADLESS_WAS.append(os.environ.get("NBA_GM_HEADLESS"))
    os.environ["NBA_GM_HEADLESS"] = "1"


def tearDownModule() -> None:
    was = _HEADLESS_WAS.pop() if _HEADLESS_WAS else None
    if was is None:
        os.environ.pop("NBA_GM_HEADLESS", None)
    else:
        os.environ["NBA_GM_HEADLESS"] = was

WAS = "team_was"
VARIANT_SECONDS = ["pick_future-was-2034-2-own", "pick_future-was-2035-2-own", "pick_future-was-2036-2-own",
                   "pick_future-was-2037-2-own", "pick_mil-2031-2", "pick_phx-2031-2"]


def fixture_save(name: str) -> Path | None:
    """output/pass2-1213/base/<name>/ in this checkout or, from a worktree, in the main checkout."""
    roots = [ROOT] + ([ROOT.parents[2]] if ROOT.parent.name == "worktrees" else [])
    for root in roots:
        folder = root / "output" / "pass2-1213" / "base" / name
        if folder.is_dir():
            return next(folder.glob("*.json"), None)
    return None


_LEAGUES: dict[str, dict] = {}


def fixture_league(name: str) -> dict | None:
    """The fixture's league as the game's server holds it, built once per test run (read-only)."""
    if name not in _LEAGUES:
        save = fixture_save(name)
        if save is None:
            return None
        from nba_gm_data.app_actions import active_canonical, load_app_canonical
        _LEAGUES[name] = active_canonical(load_app_canonical(ROOT), save)
    return _LEAGUES[name]


def player(league: dict, name: str) -> str:
    return next(p["id"] for p in league["players"] if p["name"] == name)


def seconds_variant(league: dict) -> dict:
    """Washington owns no seconds on the real save; hand it six (in memory only)."""
    from nba_gm_data import transactions as tx
    out = dict(league)
    out["draft_picks"] = deepcopy(league["draft_picks"])
    for pick in out["draft_picks"]:
        if pick["id"] in VARIANT_SECONDS:
            pick["current_owner_team_id"] = WAS
    out.pop("_transaction_pick_context_signature", None)
    return tx.with_transaction_context(out)


def two_by_two(league: dict) -> dict:
    """Washington: Evan Willis + Milwaukee's and Phoenix's 2031 seconds to New Orleans for Trevor Keels; its own 2036
    and 2037 seconds to Milwaukee for Caleb Ogunleye."""
    return {"proposal": {"date": league["meta"]["current_date"], "transfers": [
        {"from_team_id": WAS, "to_team_id": "team_nop", "assets": [
            {"kind": "player", "id": player(league, "Evan Willis")},
            {"kind": "pick", "id": "pick_mil-2031-2"}, {"kind": "pick", "id": "pick_phx-2031-2"}]},
        {"from_team_id": "team_nop", "to_team_id": WAS, "assets": [{"kind": "player", "id": player(league, "Trevor Keels")}]},
        {"from_team_id": WAS, "to_team_id": "team_mil", "assets": [
            {"kind": "pick", "id": "pick_future-was-2036-2-own"}, {"kind": "pick", "id": "pick_future-was-2037-2-own"}]},
        {"from_team_id": "team_mil", "to_team_id": WAS, "assets": [{"kind": "player", "id": player(league, "Caleb Ogunleye")}]},
    ]}}


class JointWalkTest(unittest.TestCase):
    """The branch-and-bound walk returns exactly the best allocations a full enumeration finds."""

    def brute(self, options, exact, feasible, keep):
        rows = []
        teams = sorted(options)
        for combo in itertools.product(*(options[t] for t in teams)):
            flat = [p for _c, _e, picks in combo for p in picks]
            if len(flat) != len(set(flat)):
                continue
            parts = {t: row[2] for t, row in zip(teams, combo)}
            if not feasible(parts):
                continue
            rows.append((round(exact(parts), 6), sum(row[1] for row in combo)))
        return sorted(rows)[:keep]

    def test_matches_brute_force_on_random_spaces(self):
        rng = random.Random(1213)
        for trial in range(150):
            picks = [f"p{i}" for i in range(rng.randint(3, 7))]
            price = {p: rng.uniform(1, 20) for p in picks}
            teams = [f"t{i}" for i in range(rng.randint(1, 3))]
            options = {}
            for team in teams:
                size = rng.randint(1, 2)
                sets = list(itertools.combinations(picks, size))
                chosen = rng.sample(sets, k=min(len(sets), rng.randint(1, 6)))
                options[team] = [(sum(price[p] for p in s), rng.randint(0, size), s) for s in chosen]
            surcharge = rng.choice([0.0, 2.5])  # exact cost may sit above the floors (like the pile of firsts)

            def exact(parts, surcharge=surcharge):
                flat = [p for s in parts.values() for p in s]
                return sum(price[p] for p in flat) + (surcharge if len(flat) >= 3 else 0.0)

            banned = rng.choice([None, picks[0]])

            def feasible(parts, banned=banned):
                return banned is None or sum(banned in s for s in parts.values()) == 0

            keep = rng.randint(1, 5)
            got, _steps, done = joint_allocations(options, exact, feasible, keep=keep)
            self.assertTrue(done)
            want = self.brute(options, exact, feasible, keep)
            self.assertEqual([(round(c, 6), e) for c, e, _p in got], want, f"trial {trial}")

    def test_step_limit_says_so(self):
        options = {f"t{i}": [(float(j), 0, (f"t{i}-{j}",)) for j in range(6)] for i in range(5)}
        got, steps, done = joint_allocations(options, lambda parts: sum(float(s[0].split("-")[1]) for s in parts.values()),
                                             lambda parts: True, keep=50, max_nodes=40)
        self.assertFalse(done)
        self.assertLessEqual(steps, 41)


@unittest.skipIf(fixture_save("feb05") is None, "PASS2-1213 fixture output/pass2-1213/base/feb05 not present")
class WashingtonPickYearsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.league = seconds_variant(fixture_league("feb05"))
        cls.deal = two_by_two(cls.league)
        from nba_gm_data.trade_pick_years import brute_force_pick_years, find_pick_years
        cls.result = find_pick_years(cls.league, cls.deal, WAS)
        cls.brute = brute_force_pick_years(cls.league, cls.deal, WAS)

    def test_original_refused_by_milwaukee_only(self):
        refusing = {row["team"] for row in self.result["original"]["refusals"] if row.get("team")}
        self.assertEqual(refusing, {"MIL"})

    def test_finds_the_brute_force_best(self):
        self.assertEqual(self.result["status"], "found")
        self.assertFalse(self.result["search"]["limited"])
        distinct, seen = [], set()
        for row in self.brute:
            key = frozenset(p for picks in row["parts"].values() for p in picks)
            if row["edits"] == 0 or key in seen:
                continue
            seen.add(key)
            distinct.append(row)
        got = self.result["proposals"]
        self.assertTrue(got)
        self.assertGreaterEqual(len(distinct), len(got))
        for proposal, want in zip(got, distinct):
            self.assertAlmostEqual(proposal["cost"], want["cost"], places=2)
            self.assertEqual(proposal["edits"], want["edits"])

    def test_every_proposal_keeps_the_deal_and_adds_nothing(self):
        before = sorted(a["id"] for leg in self.deal["proposal"]["transfers"] if leg["from_team_id"] == WAS
                        for a in leg["assets"] if a["kind"] == "pick")
        for proposal in self.result["proposals"]:
            self.assertTrue(all(row["accepted"] for row in proposal["teams"] if row["team"] != "WAS"))
            sent = sorted(p for picks in proposal["parts"].values() for p in picks)
            self.assertEqual(len(sent), len(before))  # same count, same round
            self.assertTrue(set(sent) <= set(VARIANT_SECONDS))
            self.assertEqual({len(v) for v in proposal["parts"].values()}, {2})
            self.assertLess(proposal["cost_change"], 0.0)
            for row in proposal["exposure"]:
                self.assertIn("expected_pick", row)

    def test_nothing_to_change_without_user_picks(self):
        from nba_gm_data.trade_pick_years import find_pick_years
        league = self.league
        deal = {"proposal": {"from_team_id": WAS, "to_team_id": "team_nop", "date": league["meta"]["current_date"],
                             "from_assets": [{"kind": "player", "id": player(league, "Evan Willis")}],
                             "to_assets": [{"kind": "player", "id": player(league, "Trevor Keels")}]}}
        self.assertEqual(find_pick_years(league, deal, WAS)["status"], "nothing_to_change")

    def test_stale_when_a_pick_has_moved(self):
        from nba_gm_data.trade_pick_years import find_pick_years
        league = dict(self.league)
        league["draft_picks"] = deepcopy(self.league["draft_picks"])
        for pick in league["draft_picks"]:
            if pick["id"] == "pick_mil-2031-2":
                pick["current_owner_team_id"] = "team_cha"
        league.pop("_transaction_pick_context_signature", None)
        self.assertEqual(find_pick_years(league, self.deal, WAS)["status"], "stale")


@unittest.skipIf(fixture_save("feb05") is None, "PASS2-1213 fixture output/pass2-1213/base/feb05 not present")
class ProtectionTermsTest(unittest.TestCase):
    """Minnesota's Feb 1 offer for LaMelo Ball, with the user's 2034 first protected 1-8 (the 2036 first goes instead
    if it lands there): Minnesota still says yes to stronger protection, which costs Washington less."""

    def test_stronger_protection_still_accepted(self):
        from nba_gm_data.pick_rules import new_protection_issue
        from nba_gm_data.trade_pick_years import find_pick_terms
        league = fixture_league("feb05")
        rule = {"type": "protected_pick", "pick_id": "pick_future-was-2034-1-own", "from": 1, "through": 8,
                "fallback_pick_ids": ["pick_future-was-2036-1-own"]}
        deal = {"proposal": {"from_team_id": WAS, "to_team_id": "team_min", "date": league["meta"]["current_date"],
                             "from_assets": [{"kind": "player", "id": player(league, n)}
                                             for n in ("Stefan Joksimovic", "Jake LaRavia", "Ryan Kalkbrenner")]
                             + [{"kind": "pick", "id": rule["pick_id"]}],
                             "to_assets": [{"kind": "player", "id": player(league, "LaMelo Ball")}]},
                "ui_pick_rules": [rule]}
        result = find_pick_terms(league, deal, WAS)
        self.assertTrue(result["original"]["accepted"])
        self.assertEqual(result["status"], "found")
        for proposal in result["proposals"]:
            self.assertLess(proposal["cost_change"], 0)
            new = proposal["pick_rules"][0]
            self.assertEqual(new["fallback_pick_ids"], rule["fallback_pick_ids"])  # nothing added
            self.assertEqual(new["pick_id"], rule["pick_id"])
            self.assertFalse(new_protection_issue(new["from"], new["through"], 1))
            self.assertGreater(new["through"], rule["through"])
            self.assertTrue(all(row["accepted"] for row in proposal["teams"] if row["team"] != "WAS"))
            self.assertIn("chance_protected", proposal["exposure"][0])


if __name__ == "__main__":
    unittest.main()
