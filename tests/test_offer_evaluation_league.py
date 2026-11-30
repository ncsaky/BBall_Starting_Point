"""An AI offer that grants a new pick swap is priced against a league that holds the swap, or dropped: it must never
stop the day with "No pick swap found" (S2-READINESS, 2026-11-29)."""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import transactions as tx

SWAP = {"id": "ai_pick_swap_x", "type": "pick_swap"}


def _offer(terms=None, transfers=False) -> dict:
    proposal = {"id": "p1", "from_team_id": "a", "to_team_id": "b",
                "from_assets": [{"kind": "pick_swap", "id": "ai_pick_swap_x"}], "to_assets": [{"kind": "player", "id": "pl"}]}
    if transfers:
        proposal["transfers"] = [{"from_team_id": "a", "to_team_id": "b", "assets": proposal["from_assets"]}]
    return {"proposal": proposal, "pick_obligation_terms": terms or []}


class OfferEvaluationLeagueTest(unittest.TestCase):
    def test_snapshot_that_holds_the_swap_is_used_as_is(self) -> None:
        snapshot = {"pick_obligations": [SWAP]}
        self.assertIs(tx.offer_evaluation_league({"pick_obligations": []}, _offer(), snapshot), snapshot)

    def test_offer_without_a_swap_keeps_its_snapshot(self) -> None:
        offer = _offer()
        offer["proposal"]["from_assets"] = [{"kind": "pick", "id": "pick1"}]
        league = {"pick_obligations": []}
        self.assertIs(tx.offer_evaluation_league(league, offer, league), league)

    def test_missing_swap_is_rebuilt_from_the_offers_own_terms(self) -> None:
        league = {"pick_obligations": []}
        rebuilt = {"pick_obligations": [SWAP]}
        with mock.patch.object(tx, "canonical_with_pending_pick_terms", return_value=rebuilt) as build:
            self.assertIs(tx.offer_evaluation_league(league, _offer(terms=[{"type": "pick_swap"}]), league), rebuilt)
        build.assert_called_once_with(league, [{"type": "pick_swap"}])

    def test_offer_nobody_can_price_is_dropped_and_counted(self) -> None:
        league = {"pick_obligations": []}
        diagnostics: dict = {}
        with mock.patch.object(tx, "prepare_ai_trade_candidate") as prepare:
            kept = tx.prepare_retained_offers(league, [_offer()], {}, diagnostics, seed=1, date="2029-02-05", config=None)
        self.assertEqual(kept, [])
        prepare.assert_not_called()
        self.assertEqual(diagnostics["unpriced_swap_offers"], 1)

    def test_multi_team_offers_are_left_to_their_own_path(self) -> None:
        league = {"pick_obligations": []}
        self.assertIs(tx.offer_evaluation_league(league, _offer(transfers=True), league), league)


if __name__ == "__main__":
    unittest.main()
