"""Pass 4: a buyer's talk about several of your players is not closed by the asset-moved sweep when one of them moves;
the talk code decides move by move (trade_talks.unavailable_check). Other offers still close as before."""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import transactions


def offer(offer_id: str, talk: dict | None) -> dict:
    return {"id": offer_id, "offer_context": {"status": "pending_user_review"}, **({"talk": talk} if talk is not None else {})}


class PruneMultiTalkTests(unittest.TestCase):
    def run_prune(self, offers):
        save = {"pending_trade_proposals": [], "user_trade_offers": offers}
        with mock.patch.object(transactions, "proposal_asset_identity_keys", return_value={"player:p1"}):
            result = transactions.prune_trade_offers_touching_assets(save, {"player:p1"})
        return save, result

    def test_live_multi_player_buying_talk_stays_open(self):
        talk = {"kind": "buy", "stage": "build", "options": ["p1", "p2", "p3"]}
        save, result = self.run_prune([offer("a", talk)])
        self.assertEqual(save["user_trade_offers"][0]["offer_context"]["status"], "pending_user_review")
        self.assertEqual(result["user_trade_offers"], 0)

    def test_single_player_finished_and_plain_offers_still_close(self):
        cases = [
            offer("one", {"kind": "buy", "stage": "build", "options": ["p1"]}),
            offer("over", {"kind": "buy", "stage": "over", "options": ["p1", "p2"]}),
            offer("sell", {"kind": "sell", "stage": "build", "options": ["p1", "p2"]}),
            offer("plain", None),
        ]
        save, result = self.run_prune(cases)
        self.assertEqual([o["offer_context"]["status"] for o in save["user_trade_offers"]], ["stale_asset_moved"] * 4)
        self.assertEqual(result["user_trade_offers"], 4)


if __name__ == "__main__":
    unittest.main()
