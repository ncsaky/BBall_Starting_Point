"""TRADE-TALKS-2: trade talks part 2 (trade_talks.py, trade_standing.py; docs/agents/tasks/trade-talks-2.md).

"Not available" to one team or to any team (league-wide: only a premium offer from a team that really wants him gets
through); asking for more within comfort steps or holds, and pressing after a final offer never brings more value,
costs standing among GMs and may end the talks; standing means fewer calls, shorter patience and a tougher price;
three-team and salary-for-picks deals are talks; a team shopping a player calls you."""
import unittest
from copy import deepcopy
from unittest.mock import patch

from nba_gm_data import trade_standing as standing
from nba_gm_data import trade_talks as talks
from nba_gm_data.save import queue_user_trade_offers

from tests.test_trade_talks import AI, USER, active, offer, opener, package

OTHER = "team_oth"


def gm_save():
    """A Stage 2 save's general-manager records: the AI team's GM and the user."""
    return {"meta": {"user_team_id": USER},
            "general_managers": {"teams": {AI: "gm_ai", USER: "gm_user"},
                                 "people": {"gm_ai": {"id": "gm_ai", "name": "Al Gm"},
                                            "gm_user": {"id": "gm_user", "name": "You", "origin": "user"}}}}


class StandingTests(unittest.TestCase):
    def setUp(self):
        self.humans = patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER])
        self.humans.start()

    def tearDown(self):
        self.humans.stop()

    def test_ledger_without_general_managers(self):
        save = {"meta": {"user_team_id": USER}}
        self.assertEqual(standing.standing(save, AI, "2027-01-20"), 0.0)
        standing.change(save, AI, "2027-01-20", gm=-4.0, league=-1.0, why="pressed")
        self.assertEqual(standing.gm_standing(save, AI, "2027-01-20"), -4.0)
        self.assertEqual(standing.league_standing(save, "2027-01-20"), -1.0)
        self.assertEqual(standing.standing(save, AI, "2027-01-20"), -5.0)
        self.assertEqual(standing.standing(save, OTHER, "2027-01-20"), -1.0)  # other GMs only feel the league part
        # Dents fade by half every 120 days.
        self.assertAlmostEqual(standing.standing(save, AI, "2027-05-20"), -2.5, places=1)
        standing.change(save, USER, "2027-01-20", gm=-9.0)  # never about the user's own team
        self.assertNotIn(USER, save["trade_market"]["standing"]["teams"])

    def test_general_manager_records_on_stage_2(self):
        save = gm_save()
        standing.change(save, AI, "2027-01-20", gm=-4.0, league=-1.0, why="pressed")
        people = save["general_managers"]["people"]
        self.assertEqual(people["gm_ai"]["standing_with_user"]["points"], -4.0)
        self.assertEqual(people["gm_user"]["standing_among_gms"]["points"], -1.0)
        self.assertNotIn("trade_market", save)
        # A new GM in that job starts fresh with you.
        save["general_managers"]["people"]["gm_new"] = {"id": "gm_new"}
        save["general_managers"]["teams"][AI] = "gm_new"
        self.assertEqual(standing.standing(save, AI, "2027-01-20"), -1.0)

    def test_a_completed_trade_mends_it_up_to_a_cap(self):
        save = {"meta": {"user_team_id": USER}}
        for _ in range(5):
            standing.trade_done(save, [AI], "2027-01-20")
        self.assertEqual(standing.gm_standing(save, AI, "2027-01-20"), standing.POSITIVE_CAP)

    def test_effects(self):
        self.assertEqual(standing.call_chance(0.0), 1.0)
        self.assertAlmostEqual(standing.call_chance(-15.0), 0.5)
        self.assertEqual(standing.call_chance(-60.0), standing.CALL_FLOOR)
        self.assertEqual([standing.patience_cut(v) for v in (0.0, -6.0, -15.0)], [0, 1, 2])
        self.assertEqual([standing.price_premium(v) for v in (-7.0, -8.0, -16.0)], [0.0, 2.0, 4.0])
        self.assertEqual([standing.words(v) for v in (0.0, -5.0, -7.0, -10.0, -20.0)],
                         ["Good", "Good", "Cool", "Strained", "Poor"])

    def test_fewer_calls_from_a_gm_you_pressed(self):
        save = {"meta": {"user_team_id": USER}}
        standing.change(save, AI, "2027-01-20", gm=-20.0)
        rows = [offer(f"o{i}", subject=f"u{i}") for i in range(200)]
        passed = sum(standing.call_passes(save, row, AI, "2027-01-20") for row in rows)
        self.assertTrue(45 < passed < 90, passed)  # about a third get through at -20 (seeded on each offer)
        self.assertEqual(passed, sum(standing.call_passes(save, row, AI, "2027-01-20") for row in rows))
        with patch("nba_gm_data.save.add_news"):
            queue_user_trade_offers(save, deepcopy(rows), "2027-01-20")
        self.assertEqual(len(save["user_trade_offers"]), passed)


class AskTests(unittest.TestCase):
    def run_moves(self, talk, moves, packages, *, asks=2, holds=False, walks=False, save=None):
        save = save if save is not None else {"meta": {"user_team_id": USER}}
        row = offer()
        row["talk"] = talk
        with patch.object(talks, "asks_allowed", return_value=asks), \
             patch.object(talks, "_holds", return_value=holds), patch.object(talks, "_walks_out", return_value=walks), \
             patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
             patch.object(talks, "ladder", side_effect=lambda a, o, t, p, u, steps: deepcopy(
                 packages if steps >= len(packages) else ([packages[-1]] if steps == 1 else packages[:steps]))):
            for move, extra in moves:
                talks.act(active(), save, row, move, extra, USER, "2027-01-20")
        return save, row["talk"]

    LADDER = [package(9.0, 1.0, "first"), package(6.0, 2.0, "second"), package(3.0, 4.0, "best")]

    def test_pressing_never_brings_more_and_costs_standing(self):
        save, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u1"})] + [("ask_more", {})] * 5,
                                    self.LADDER)
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "best")
        self.assertEqual(talk["presses"], 3)
        self.assertEqual(standing.gm_standing(save, AI, "2027-01-20"), 3 * standing.PRESS_GM)
        self.assertEqual(standing.league_standing(save, "2027-01-20"), 3 * standing.PRESS_LEAGUE)

    def test_the_gm_can_end_the_talks_over_pressing(self):
        save, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u1"}), ("best_offer", {}),
                                               ("ask_more", {})], self.LADDER, walks=True)
        self.assertEqual((talk["stage"], talk["outcome"]), ("over", "they_walked"))
        self.assertIn("moving on", talk["thread"][-1]["text"])
        self.assertEqual(standing.gm_standing(save, AI, "2027-01-20"), standing.PRESS_GM + standing.WALKED_OUT_GM)

    def test_a_hold_uses_an_ask_and_gives_nothing(self):
        save, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u1"}), ("ask_more", {}), ("ask_more", {})],
                                    self.LADDER, holds=True)
        self.assertEqual(talks.current_package(talk)["to_assets"][0]["id"], "first")
        self.assertTrue(talk["final"])
        self.assertEqual(talk["thread"][-1]["text"],
                         "We like where we are. That's our best offer. We've gone back and forth enough.")
        self.assertEqual(talk["final_why"], "patience")
        self.assertEqual(standing.standing(save, AI, "2027-01-20"), 0.0)  # within its comfort: no cost

    def test_walking_away_after_asking_costs_a_little(self):
        save, _ = self.run_moves(opener(), [("ask_about", {"player_id": "u1"}), ("ask_more", {}), ("walk_away", {})],
                                 self.LADDER)
        self.assertEqual(standing.gm_standing(save, AI, "2027-01-20"), standing.WALK_AFTER_ASKS_GM)
        save, _ = self.run_moves(opener(), [("ask_about", {"player_id": "u1"}), ("walk_away", {})], self.LADDER)
        self.assertEqual(standing.standing(save, AI, "2027-01-20"), 0.0)

    def test_poor_standing_means_shorter_patience_and_its_best_held_back(self):
        save = {"meta": {"user_team_id": USER}}
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            standing.change(save, AI, "2027-01-20", gm=-16.0)
        _, talk = self.run_moves(opener(), [("ask_about", {"player_id": "u1"})], self.LADDER, asks=3, save=save)
        self.assertEqual(talk["comfort"], 1)  # three asks, two fewer at -16
        self.assertTrue(talk["tough"])

    def test_holds_and_walk_outs_follow_the_office(self):
        savvy = {"front_office_traits": {AI: {"savvy": 80.0, "patience": 20.0}, OTHER: {"savvy": 30.0, "patience": 80.0}}}
        self.assertEqual(talks.hold_chance(savvy, AI), 0.40)
        self.assertEqual(talks.hold_chance(savvy, OTHER), 0.05)
        self.assertEqual(talks.walk_out_chance(savvy, AI, 1), 0.52)
        self.assertEqual(talks.walk_out_chance(savvy, OTHER, 1), 0.28)
        self.assertEqual(talks.walk_out_chance(savvy, OTHER, 3), 0.88)
        row = offer()
        self.assertEqual(talks._roll(row, "hold|1"), talks._roll(deepcopy(row), "hold|1"))  # no game dice

    def test_the_ladder_holds_back_its_best_and_filters_below_a_price(self):
        rows = [dict(package(9.0, 1.0, "first"), id="p1"), dict(package(6.0, 2.0, "second"), id="p2"),
                dict(package(3.0, 4.0, "best"), id="p3")]
        found = [{"proposal": {k: v for k, v in r.items() if k not in {"price", "user_net"}}, "price": r["price"],
                  "user_net": r["user_net"]} for r in rows]
        with patch.object(talks, "_package", side_effect=lambda c, p, u: {**c["proposal"], "price": c["price"],
                                                                          "user_net": c["user_net"]}), \
             patch.object(talks, "_accepted_by_partner", return_value=True), \
             patch("nba_gm_data.transactions.find_trade_for_assets", return_value={"candidates": found}):
            talk = dict(opener("sell", ("a1",)), subject_id="a1")
            shop = offer(kind="sell")
            shop["offer_context"]["source"] = talks.SHOPPING_SOURCE
            self.assertEqual([p["id"] for p in talks.ladder(active(), shop, talk, "a1", USER, 5)], ["p1", "p2", "p3"])
            talk["tough"] = True
            self.assertEqual([p["id"] for p in talks.ladder(active(), shop, talk, "a1", USER, 5)], ["p1", "p2"])
            talk.update(tough=False, min_price=5.0)  # only prices that beat the best rival bid
            self.assertEqual([p["id"] for p in talks.ladder(active(), shop, talk, "a1", USER, 5)], ["p1", "p2"])


class OffMarketTests(unittest.TestCase):
    def setUp(self):
        self.humans = patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER])
        self.humans.start()

    def tearDown(self):
        self.humans.stop()

    def test_league_wide_lasts_until_the_summer_for_every_team(self):
        save = {"meta": {"user_team_id": USER}}
        talks.remember_not_available(save, AI, ["u1"], "2027-01-20", league_wide=True)
        self.assertEqual(save["trade_market"]["not_available"]["*|u1"]["until"], "2027-07-01")
        self.assertTrue(talks.not_available(save, OTHER, "u1", "2027-06-30"))
        self.assertFalse(talks.not_available(save, OTHER, "u1", "2027-07-02"))
        self.assertEqual(talks._summer_after("2027-08-10"), "2028-07-01")
        self.assertTrue(talks.offer_remembered(save, offer(), "2027-02-01"))
        self.assertFalse(talks.offer_remembered(save, offer(subject="u2"), "2027-02-01"))
        premium = offer()
        premium["offer_context"]["premium_for_off_market"] = True
        self.assertFalse(talks.offer_remembered(save, premium, "2027-02-01"))
        self.assertEqual([r["player_id"] for r in talks.off_market_list(save, active(), "2027-02-01")], ["u1"])
        self.assertTrue(talks.put_back(save, "u1"))
        self.assertFalse(talks.offer_remembered(save, offer(), "2027-02-01"))

    def test_the_move_takes_a_scope(self):
        save = {"meta": {"user_team_id": USER}}
        row = offer()
        row["talk"] = opener()
        talks.act(active(), save, row, "not_available", {"player_id": "u1", "scope": "league"}, USER, "2027-01-20")
        self.assertIn("*|u1", save["trade_market"]["not_available"])
        self.assertIn("Ann Guard is off the market.", [line["text"] for line in row["talk"]["thread"]])
        self.assertEqual(row["talk"]["options"], ["u2", "u3"])

    def test_the_day_keeps_one_premium_offer_at_most(self):
        save = {"meta": {"user_team_id": USER}}
        talks.remember_not_available(save, AI, ["u1"], "2027-01-20", league_wide=True)
        rows = [offer("a"), offer("b"), offer("c", subject="u2")]
        built = []

        def premium(active_league, s, row, user, today):
            built.append(row["proposal"]["id"])
            return dict(row, offer_context={"premium_for_off_market": True})
        with patch.object(talks, "premium_offer", side_effect=premium):
            out = talks.screen_off_market(lambda: {}, save, rows, USER, "2027-01-25")
        self.assertEqual(built, ["a"])  # one check a day
        self.assertEqual([r["proposal"]["id"] for r in out], ["a", "c"])

    def test_a_premium_needs_a_top_target_and_picks_that_land_on_it(self):
        row = {"id": "u1", "market": 80.0}
        self.assertEqual(talks.premium_needed(row), 12.0)
        self.assertEqual(talks.premium_needed({"market": 30.0}), talks.PREMIUM_MIN)
        self.assertEqual(talks.premium_cap(row), 32.0)
        self.assertEqual(talks.premium_cap({"market": 30.0}), 14.0)
        save = {"meta": {"user_team_id": USER}}
        league = active()
        best = package(5.0, -2.0, "best")
        with patch("nba_gm_data.trade_targets.player_rows", return_value={"u1": row}), \
             patch.object(talks, "really_wants", return_value=False):
            self.assertIsNone(talks.premium_offer(league, save, offer(), USER, "2027-01-25"))
        league["draft_picks"] = [
            {"id": f"p{i}", "current_owner_team_id": AI, "round": 2 if i < 3 else 1, "season": "2029", "label": f"P{i}"}
            for i in range(4)]
        overpay_by_picks = {1: 4.0, 2: 9.0, 3: 40.0}  # what each pick costs the buyer in its own eyes

        def evaluate(active_league, trial, today, seed):
            added = [a for a in trial["to_assets"] if a["id"].startswith("p")]
            cost = sum(overpay_by_picks.get(int(a["id"][1:]) + 1, 0.0) for a in added)
            return {"proposal": {"id": "fresh", "from_team_id": USER, "to_team_id": AI, "from_assets": trial["from_assets"],
                                 "to_assets": trial["to_assets"]},
                    "legality": {"status": "legal"}, "accepted_by_all": cost == 0,
                    "evaluations": [{"perspective_team_id": AI, "accepted": cost == 0, "net_value": 5.0 - cost,
                                     "acceptance_threshold": 0.0},
                                    {"perspective_team_id": USER, "accepted": True, "net_value": -2.0 + cost}]}
        with patch("nba_gm_data.trade_targets.player_rows", return_value={"u1": row}), \
             patch.object(talks, "really_wants", return_value=True), \
             patch.object(talks, "ladder", return_value=[best]), \
             patch("nba_gm_data.transactions.tradeable_picks_for_team", side_effect=lambda a, t: a["draft_picks"]), \
             patch("nba_gm_data.transactions.pick_asset_value", side_effect=lambda p, phase: float(p["id"][1:])), \
             patch.object(talks, "partner_price", side_effect=lambda c, p: next(
                 e["net_value"] for e in c["evaluations"] if e["perspective_team_id"] == p)), \
             patch.object(talks, "fresh_candidate", side_effect=evaluate):
            made = talks.premium_offer(league, save, offer(), USER, "2027-01-25")
            self.assertEqual([a["id"] for a in made["proposal"]["to_assets"]][-2:], ["p0", "p1"])  # 4 + 9 >= 12
            premium = made["offer_context"]["premium"]
            self.assertEqual((premium["needed"], premium["overpay"], premium["base_price"]), (12.0, 13.0, 5.0))
            self.assertTrue(made["offer_context"]["premium_for_off_market"])
            self.assertTrue(next(e for e in made["evaluations"] if e["perspective_team_id"] == AI)["accepted"])
            self.assertEqual(talks.asks_allowed(league, made, AI), 0)  # its best, final
            self.assertTrue(talks.premium_still_good(made, made, AI))
            richer = deepcopy(made)
            richer["evaluations"][0]["net_value"] = -40.0  # it would now pay far past its premium cap
            self.assertFalse(talks.premium_still_good(made, richer, AI))


class PremiumCallTests(unittest.TestCase):
    def test_a_team_that_really_wants_him_calls_every_two_weeks_at_most(self):
        save = {"meta": {"user_team_id": USER}}
        talks.remember_not_available(save, AI, ["u1"], "2027-01-20", league_wide=True)
        league = active()
        built = []

        def premium(active_league, s, stub, user, today):
            built.append(stub["proposal"]["to_team_id"])
            return {"proposal": {"id": "premium"}, "offer_context": {"premium_for_off_market": True}}
        rows = {"u1": {"id": "u1", "team_id": USER, "name": "Ann Guard", "market": 70.0}}
        with patch("nba_gm_data.trade_targets.player_rows", return_value=rows), \
             patch.object(talks, "really_wants", side_effect=lambda a, team, row: team == AI), \
             patch.object(talks, "premium_offer", side_effect=premium):
            self.assertEqual(len(talks.premium_calls(lambda: league, save, USER, "2027-01-21")), 1)
            self.assertEqual(talks.premium_calls(lambda: league, save, USER, "2027-01-30"), [])  # not yet
            self.assertEqual(len(talks.premium_calls(lambda: league, save, USER, "2027-02-04")), 1)
        self.assertEqual(built, [AI, AI])


def multi_offer(kind="absorb_salary_for_picks"):
    legs = [{"from_team_id": OTHER, "to_team_id": USER, "assets": [{"kind": "player", "id": "o1", "label": "Big Contract"}]},
            {"from_team_id": AI, "to_team_id": USER, "assets": [{"kind": "pick", "id": "pick_ai_2030_2"}]},
            {"from_team_id": USER, "to_team_id": OTHER, "assets": [{"kind": "pick", "id": "pick_usr_2031_2"}]},
            {"from_team_id": OTHER, "to_team_id": AI, "assets": [{"kind": "player", "id": "o2", "label": "Star"}]},
            {"from_team_id": AI, "to_team_id": OTHER, "assets": [{"kind": "player", "id": "a1", "label": "Dee Wing"}]}]
    context = {"status": "pending_user_review"}
    if kind:
        context.update(kind=kind, absorbed_player_id="o1", payer_team_id=AI)
    return {"proposal": {"id": "m1", "transfers": legs}, "offer_context": context, "bounded_ai_acceptance": True,
            "evaluations": [{"perspective_team_id": AI, "accepted": True, "net_value": 3.0, "acceptance_threshold": 0.0},
                            {"perspective_team_id": USER, "accepted": True, "net_value": 2.0}],
            "legality": {"status": "legal"}}


def multi_league():
    league = active()
    league["teams"].append({"id": OTHER, "abbrev": "OTH"})
    league["players"] += [{"id": "o1", "name": "Big Contract", "team_id": OTHER},
                          {"id": "o2", "name": "Star", "team_id": OTHER}]
    return league


class MultiTalkTests(unittest.TestCase):
    def test_shape(self):
        row = multi_offer()
        self.assertEqual(talks.talk_kind(row, USER), "multi")
        self.assertEqual(talks.partner_id(row, USER), AI)
        self.assertEqual(talks.subject_id(row, USER), "o1")
        plain = multi_offer(kind=None)
        self.assertEqual(talks.subject_id(plain, USER), "o1")  # the first player coming to you
        self.assertEqual(talks.partner_id(plain, USER), AI)  # the team sending you the most (ties: by id)
        self.assertNotEqual(talks.group_key(row, USER).split("|")[0], "talk")

    def test_opener_terms_asks_and_best(self):
        league = multi_league()
        talk = talks.new_talk(league, {}, multi_offer(), USER, "2027-01-20")
        self.assertIn("AIT needs a team to take on Big Contract's contract", talk["thread"][0]["text"])
        plain = talks.new_talk(league, {}, multi_offer(kind=None), USER, "2027-01-20")
        self.assertIn("three-team deal", plain["thread"][0]["text"])

        steps = iter([{"id": "m2", "transfers": [], "price": 1.0, "user_net": 3.0, "candidate": {"proposal": {"id": "m2"}}},
                      None])
        save = {"meta": {"user_team_id": USER}}
        row = multi_offer()
        with patch.object(talks, "asks_allowed", return_value=3), patch.object(talks, "_holds", return_value=False), \
             patch.object(talks, "_walks_out", return_value=False), \
             patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]), \
             patch.object(talks, "_multi_next", side_effect=lambda *a: next(steps)):
            talks.act(league, save, row, "ask_about", {}, USER, "2027-01-20")
            self.assertEqual(row["talk"]["stage"], "offer")
            self.assertIn("You'd get Big Contract", row["talk"]["thread"][-1]["text"])
            talks.act(league, save, row, "ask_more", {}, USER, "2027-01-20")
            self.assertEqual(talks.current_package(row["talk"])["id"], "m2")
            talks.act(league, save, row, "ask_more", {}, USER, "2027-01-20")  # it won't add another pick
            self.assertTrue(row["talk"]["final"])
            self.assertEqual(row["talk"]["thread"][-1]["text"],
                             "That's as far as we go. We can't add any more and still make it work for us.")
            self.assertEqual(standing.standing(save, AI, "2027-01-20"), 0.0)
            talks.act(league, save, row, "ask_more", {}, USER, "2027-01-20")  # now that's pressing
            self.assertEqual(standing.gm_standing(save, AI, "2027-01-20"), standing.PRESS_GM)
        self.assertEqual(talks.multi_candidate(row, talks.current_package(row["talk"])), {"proposal": {"id": "m2"}})

    def test_its_own_rule_decides_each_step(self):
        row = multi_offer()
        with patch("nba_gm_data.multi_team_trades.bounded_multi_team_accept", return_value=False) as rule:
            self.assertFalse(talks._multi_accepted(active(), row, {"legality": {"status": "legal"}}))
        rule.assert_called_once()
        plain = multi_offer(kind=None)
        plain.pop("bounded_ai_acceptance")
        candidate = {"legality": {"status": "legal"},
                     "evaluations": [{"perspective_team_id": AI, "accepted": True},
                                     {"perspective_team_id": OTHER, "accepted": False}]}
        self.assertFalse(talks._multi_accepted(active(), plain, candidate))
        candidate["evaluations"][1]["accepted"] = True
        self.assertTrue(talks._multi_accepted(active(), plain, candidate))


class ShoppingCallTests(unittest.TestCase):
    def shop_save(self, started="2027-01-20", status="shopping"):
        return {"meta": {"user_team_id": USER},
                "trade_market": {"shopping": {
                    "a1": {"player_id": "a1", "player_name": "Dee Wing", "seller_id": AI, "started": started,
                           "status": status, "decide_by": "2027-02-01", "reasons": ["older_than_team_timeline"],
                           "bids": [{"price": 4.0}]},
                    "a2": {"player_id": "a2", "player_name": "Eve", "seller_id": OTHER, "started": started,
                           "status": status, "decide_by": "2027-02-01", "reasons": []}}}}

    def test_one_call_a_day_and_it_ends_with_the_shopping(self):
        save = self.shop_save()
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            self.assertEqual(talks.open_shopping_talks(save, "2027-01-20", {"a1": 70.0, "a2": 50.0}), 1)
            self.assertEqual(talks.open_shopping_talks(save, "2027-01-20", {"a1": 70.0, "a2": 50.0}), 1)
            self.assertEqual(talks.open_shopping_talks(save, "2027-01-20", {"a1": 70.0, "a2": 50.0}), 0)
        calls = save["user_trade_offers"]
        self.assertEqual([talks.subject_id(c) for c in calls], ["a1", "a2"])  # the more valuable first
        self.assertEqual(talks.talk_kind(calls[0], USER), "sell")
        self.assertTrue(talks.is_shopping_call(calls[0]))
        talk = talks.new_talk(active(), save, calls[0], USER, "2027-01-20")
        self.assertEqual(talk["thread"][0]["text"], "AIT is taking offers on Dee Wing. We want young players and picks back.")
        self.assertEqual(talks.shop_min_price(save, calls[0], "a1"), 5.0)  # beat the best bid by the market's step
        save["trade_market"]["shopping"]["a1"]["status"] = "sold"
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            talks.open_shopping_talks(save, "2027-01-21")
        self.assertEqual(calls[0]["offer_context"]["status"], "shopping_over")
        self.assertEqual(calls[1]["offer_context"]["status"], "pending_user_review")

    def test_no_call_for_old_shopping_or_a_player_you_turned_down(self):
        save = self.shop_save(started="2027-01-10")
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            self.assertEqual(talks.open_shopping_talks(save, "2027-01-20"), 0)
            save = self.shop_save()
            talks.remember_not_available(save, AI, ["a1"], "2027-01-19")
            talks.remember_not_available(save, OTHER, ["a2"], "2027-01-19")
            self.assertEqual(talks.open_shopping_talks(save, "2027-01-20"), 0)


class TradeWindowTests(unittest.TestCase):
    def test_a_gm_you_pressed_wants_a_little_more(self):
        from nba_gm_data.app_actions import mark_standing_refusal, standing_price_ask
        save = {"meta": {"user_team_id": USER}}
        candidate = {"proposal": {"id": "c"}, "accepted_by_all": True,
                     "evaluations": [{"perspective_team_id": AI, "accepted": True, "net_value": 1.0,
                                      "acceptance_threshold": 0.0},
                                     {"perspective_team_id": USER, "accepted": True, "net_value": 0.0}]}
        league = active()
        self.assertIsNone(standing_price_ask(league, save, candidate, [AI], "2027-01-20"))
        with patch("nba_gm_data.save.human_controlled_team_ids", return_value=[USER]):
            standing.change(save, AI, "2027-01-20", gm=-10.0)
        with patch("nba_gm_data.trade_market.evaluation_price", return_value=1.0):
            ask = standing_price_ask(league, save, candidate, [AI], "2027-01-20")
        self.assertEqual(ask["required_price"], 2.0)
        refused = mark_standing_refusal(candidate, ask)
        self.assertFalse(refused["accepted_by_all"])
        self.assertEqual(refused["evaluations"][0]["decision"], "reject_standing")
        self.assertTrue(candidate["accepted_by_all"])  # its own valuation untouched
        with patch("nba_gm_data.trade_market.evaluation_price", return_value=2.5):
            self.assertIsNone(standing_price_ask(league, save, candidate, [AI], "2027-01-20"))


if __name__ == "__main__":
    unittest.main()
