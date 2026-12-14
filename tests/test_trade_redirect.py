"""Redirect an incoming player (PASS2-1213): Minnesota's real Feb 3 2031 offer to Washington on the Feb 5 fixture
(Vince Williams Jr. for Donte DiVincenzo, Jaden Ivey and Joan Beringer), sending DiVincenzo (and, as the desirable
case, Beringer) straight on to a third team in one deal."""
from __future__ import annotations

import sys
import unittest
from copy import deepcopy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from tests.test_trade_pick_years import (WAS, fixture_league, fixture_save, player,  # noqa: E402,F401
                                        setUpModule, tearDownModule)   # headless only while these tests run


def minnesota_offer(league: dict) -> dict:
    return {"proposal": {"from_team_id": WAS, "to_team_id": "team_min", "date": league["meta"]["current_date"],
                         "from_assets": [{"kind": "player", "id": player(league, "Vince Williams Jr.")}],
                         "to_assets": [{"kind": "player", "id": player(league, n)}
                                       for n in ("Donte DiVincenzo", "Jaden Ivey", "Joan Beringer")]}}


@unittest.skipIf(fixture_save("feb05") is None, "PASS2-1213 fixture output/pass2-1213/base/feb05 not present")
class RedirectTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from nba_gm_data import transactions as tx
        from nba_gm_data.trade_redirect import find_redirects
        cls.league = tx.with_transaction_context(fixture_league("feb05"))
        cls.deal = minnesota_offer(cls.league)
        cls.divincenzo = player(cls.league, "Donte DiVincenzo")
        cls.beringer = player(cls.league, "Joan Beringer")
        cls.dv = find_redirects(cls.league, cls.deal, WAS, cls.divincenzo)
        cls.jb = find_redirects(cls.league, cls.deal, WAS, cls.beringer)

    def assert_route_sound(self, route, moved):
        from nba_gm_data.trade_pick_years import condition_key
        from nba_gm_data import transactions as tx
        self.assertEqual(route["candidate"]["legality"]["status"], "legal")
        self.assertTrue(route["partner_accepts"])
        for row in route["teams"]:
            if row["team_id"] != WAS:
                self.assertTrue(row["accepted"], row)
        legs = route["legs"]
        self.assertTrue(any(leg["from_team_id"] == "team_min" and leg["to_team_id"] == route["team_id"]
                            and {"kind": "player", "value": moved} in leg["assets"] for leg in legs))
        self.assertFalse(any(leg["to_team_id"] == WAS and {"kind": "player", "value": moved} in leg["assets"]
                             for leg in legs))
        # The rest of the deal stands: Williams still goes to Minnesota, the other two still come to Washington.
        self.assertTrue(any(leg["from_team_id"] == WAS and leg["to_team_id"] == "team_min" for leg in legs))
        for cost in route["cost"]:  # only plain picks are spent, each named with its exposure
            pick = tx.pick_by_id(self.league, cost["id"])
            key = condition_key(self.league, pick)
            self.assertIsNotNone(key, cost)
            self.assertFalse(key[2], cost)
        self.assertEqual(len(route["cost_exposure"]), len([c for c in route["cost"] if c["kind"] == "pick"]))
        if route["group"] == "salary_relief":
            self.assertFalse(any(r["kind"] == "player" for r in route["returns"]))
            self.assertLess(route["salary_change"], 0)

    def test_divincenzo_routes(self):
        self.assertEqual(self.dv["status"], "found", self.dv.get("text"))
        self.assertTrue(self.dv["original"]["accepted"])
        routes = self.dv["routes"]
        self.assertTrue(routes)
        for route in routes:
            self.assert_route_sound(route, self.divincenzo)
        groups = [r["group"] for r in routes]
        self.assertEqual(groups, sorted(groups, key=lambda g: g != "salary_relief"))  # salary relief listed first
        self.assertFalse(self.dv["search"]["limited"])

    def test_beringer_draws_offers(self):
        self.assertEqual(self.jb["status"], "found")
        kinds = {r["kind"] for r in self.jb["routes"]}
        self.assertIn("offers_value", kinds)
        for route in self.jb["routes"]:
            self.assert_route_sound(route, self.beringer)
            self.assertEqual(route["cost"], [])  # teams want him: nothing of yours is spent

    def test_one_team_verdict_matches_whole_deal(self):
        """The search screens each third team on its own evaluation; the whole-deal check must agree."""
        from nba_gm_data.trade_pick_years import _spec_legs, deal_legs, full_check
        from nba_gm_data.trade_redirect import nominal_return, own_verdict
        from nba_gm_data import transactions as tx
        base = deepcopy(deal_legs(self.deal))
        for leg in base:
            leg["assets"] = [a for a in leg["assets"] if a["id"] != self.divincenzo]
        used = tx.proposal_asset_identity_keys({"proposal": {"transfers": deal_legs(self.deal)}})
        compared = 0
        for team in ("team_uta", "team_nyk", "team_bos", "team_mia", "team_mil", "team_ind"):
            nominal = nominal_return(self.league, team, WAS, used, 8_700_000)
            if nominal is None:
                continue
            back = {"kind": nominal["asset"]["kind"], "id": str(nominal["asset"]["value"])}
            legs = base + [{"from_team_id": "team_min", "to_team_id": team,
                            "assets": [{"kind": "player", "id": self.divincenzo}]},
                           {"from_team_id": team, "to_team_id": WAS, "assets": [back]}]
            ok, _margin = own_verdict(self.league, legs, team, date=self.league["meta"]["current_date"])
            whole = full_check(self.league, _spec_legs(legs), [], multi=True, user_id=WAS, seed=1,
                               date=self.league["meta"]["current_date"], deal={})
            if whole["legality"]["status"] != "legal":
                continue
            mine = next(e for e in whole["evaluations"] if e.get("perspective_team_id") == team)
            self.assertEqual(ok, bool(mine.get("accepted")), team)
            compared += 1
        self.assertGreaterEqual(compared, 3)

    def test_not_incoming(self):
        from nba_gm_data.trade_redirect import find_redirects
        result = find_redirects(self.league, self.deal, WAS, player(self.league, "Vince Williams Jr."))
        self.assertEqual(result["status"], "not_incoming")

    def test_stale_when_the_player_has_moved(self):
        from nba_gm_data.trade_redirect import find_redirects
        league = dict(self.league)
        league["players"] = deepcopy(self.league["players"])
        for row in league["players"]:
            if row["id"] == self.divincenzo:
                row["team_id"] = "team_bos"
        self.assertEqual(find_redirects(league, self.deal, WAS, self.divincenzo)["status"], "stale")


if __name__ == "__main__":
    unittest.main()
