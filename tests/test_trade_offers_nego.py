"""PASS6-NEGO: private Builder checks, real offers and GMs who remember them (trade_offers.py;
docs/agents/tasks/pass6-1215-nego.md).

A Check writes nothing and reads in bands, never more than one band from his real answer and never his exact line; Make
offer is a talk with his real answer, patience and memory; a materially worse offer about the same player soon after
an offer he would have taken gets a reaction, waived by an injury, a trade or signing, time, or a different player."""
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa
from nba_gm_data import trade_offers as offers
from nba_gm_data import trade_talks as talks
from nba_gm_data.trade_standing import standing

USER, AI, OTHER = "team_usr", "team_ai", "team_oth"
DAY = "2034-12-16"


def league():
    return {"meta": {"current_date": DAY},
            "teams": [{"id": USER, "abbrev": "USR"}, {"id": AI, "abbrev": "AIT"}, {"id": OTHER, "abbrev": "OTH"}],
            "players": [{"id": "star", "name": "Sam Star", "team_id": AI}, {"id": "role", "name": "Rob Role", "team_id": AI},
                        {"id": "u1", "name": "Ann One", "team_id": USER}, {"id": "u2", "name": "Bo Two", "team_id": USER},
                        {"id": "u3", "name": "Cy Three", "team_id": USER}],
            "player_asset_valuations": [{"player_id": "star", "player_value": 70.0}, {"player_id": "role", "player_value": 40.0},
                                        {"player_id": "u1", "player_value": 60.0}, {"player_id": "u2", "player_value": 50.0},
                                        {"player_id": "u3", "player_value": 30.0}],
            "draft_picks": []}


def named(active):
    from nba_gm_data.transactions import normalize_name
    for player in active["players"]:
        player["normalized_name"] = normalize_name(player["name"])
    return active


def game():
    return {"meta": {"user_team_id": USER}, "state": {"current_date": DAY}, "user_trade_offers": []}


def spec(ident, kind="player"):
    return {"kind": kind, "id": ident, "label": ident}


def deal(give, get="star"):
    return {"from_team_id": USER, "to_team_id": AI, "from_assets": [spec(g) for g in give], "to_assets": [spec(get)]}


def payload(give, get="star", **extra):
    return {"from_team": "USR", "to_team": "AIT", "from_assets": [{"kind": "player", "id": g} for g in give],
            "to_assets": [{"kind": "player", "id": get}], **extra}


# What the AI team's own check makes of a package, in star-scale points over its price (deal_scale 1).
PRICES = {("u1", "star"): 10.0, ("u2", "star"): 3.0, ("u3", "star"): -8.0, ("u1", "u2", "star"): 18.0,
          ("u2", "role"): 4.0, ("u3", "role"): -30.0}


def candidate(package, *, price=None, legal=True, reasons=()):
    key = tuple(sorted(a["id"] for a in package.get("from_assets") or [])) + tuple(a["id"] for a in package.get("to_assets") or [])
    price = PRICES.get(key, 0.0) if price is None else price
    them = {"perspective_team_id": AI, "net_value": price, "acceptance_threshold": 0.0, "deal_scale": 1.0,
            "accepted": legal and price >= 0 and not reasons, "decision_reasons": list(reasons) + (
                [f"Net value {price:.2f} is below the required 0.00."] if price < 0 else []),
            "incoming_value": 50.0, "outgoing_value": 40.0, "personality_adjustments": {"total": 0.0},
            "notes": f"net {price} vs threshold 0"}
    you = {"perspective_team_id": USER, "net_value": 5.0, "acceptance_threshold": 1.0, "accepted": True}
    return {"proposal": {"id": "c", **deepcopy(package)}, "evaluations": [them, you],
            "legality": {"status": "legal" if legal else "illegal", "issues": [] if legal else ["Salaries do not match."]}}


class Patched(unittest.TestCase):
    """The engine's own check, counters and the GM's patience stand in as fixed numbers."""

    def setUp(self):
        self.patches = [
            patch.object(offers, "offer_candidate", side_effect=lambda active, package, today, seed: candidate(package)),
            patch.object(offers, "words", side_effect=lambda active, package, user: (
                " and ".join(a["id"] for a in package["from_assets"]), " and ".join(a["id"] for a in package["to_assets"]))),
            patch("nba_gm_data.trade_counters.user_counter", return_value=None),
            patch.object(talks, "asks_allowed", return_value=2),
            patch.object(talks, "walk_out_chance", return_value=0.0),
        ]
        for item in self.patches:
            item.start()
        self.active, self.save = league(), game()

    def tearDown(self):
        for item in self.patches:
            item.stop()

    def offer(self, give, get="star", day=DAY, **extra):
        return offers.make_offer(self.active, self.save, payload(give, get, **extra), USER, day)

    def last_words(self, result):
        return result["talk"]["thread"][-1]["text"]


class ReadTests(Patched):
    def test_bands_are_never_more_than_one_from_the_noiseless_band(self):
        for spread in offers.READ_SPREAD.values():
            for step in range(-800, 801):
                margin = step / 20.0
                true = offers.BAND_ORDER.index(offers.band_for(margin))
                for o in range(-20, 21):
                    shown = offers.BAND_ORDER.index(offers.band_for(margin + spread * o / 20.0 * 0.9999))
                    self.assertLessEqual(abs(shown - true), 1, (margin, spread, o))

    def test_the_offset_is_fixed_for_two_weeks_and_moves_after(self):
        first = offers.read_offset(self.save, AI, USER, DAY)
        self.assertEqual(first, offers.read_offset(self.save, AI, USER, DAY))
        days = [f"2034-12-{d:02d}" for d in range(1, 32)] + [f"2035-01-{d:02d}" for d in range(1, 32)]
        values = {offers.read_offset(self.save, AI, USER, d) for d in days}
        self.assertGreater(len(values), 2)                    # it changes every two weeks
        self.assertLessEqual(len(values), 6)                  # ... and only then
        self.assertTrue(all(-1.0 <= v < 1.0 for v in values))

    def test_a_check_reads_in_words_and_a_rule_is_said_as_its_reason(self):
        read = offers.private_read(self.active, self.save, candidate(deal(["u1"])), USER, DAY)
        self.assertEqual(read["band"], offers.band_for(10.0 + 3.5 * offers.read_offset(self.save, AI, USER, DAY)))
        self.assertEqual(read["precision"], "reputation")      # no dealings yet: from his reputation only
        refused = offers.private_read(self.active, self.save, candidate(deal(["u1"]), reasons=[
            "Core commitment: Sam Star is the franchise's icon; the owner will not trade him unless he asks out."]), USER, DAY)
        self.assertEqual((refused["band"], refused["word"]), ("no", "Not interested"))
        self.assertTrue(refused["line"].startswith("Sam Star is the franchise's icon"))
        blocked = offers.private_read(self.active, self.save, candidate(deal(["u1"]), legal=False), USER, DAY)
        self.assertEqual((blocked["word"], blocked["line"]), ("Not possible", "Salaries do not match."))
        self.assertIn(blocked["if_legal"], {"Would likely accept", "Close"})

    def test_the_exact_line_cannot_be_found_by_stepping(self):
        # Every margin in an eight-point window reads "Close", and where the window sits is the GM's hidden offset.
        shift = 3.5 * offers.read_offset(self.save, AI, USER, DAY)
        steps = [m / 4 for m in range(-60, 61)]
        flips = [m for a, m in zip(steps, steps[1:]) if offers.band_for(a + shift) != offers.band_for(m + shift)]
        self.assertNotIn(0.0, flips)
        self.assertTrue(all(abs(abs(f + shift) - 4.0) <= 0.25 or abs(f + shift + 20.0) <= 0.25 for f in flips))

    def test_a_private_check_writes_nothing_even_for_a_shopped_player(self):
        self.save["trade_market"] = {"shopping": {"star": {"status": "shopping", "seller_id": AI, "player_name": "Sam Star"}}}
        before = deepcopy(self.save)

        def competition(active, save, cand, user, day):  # the market's own call records your bid on what it is given
            entry = save["trade_market"]["shopping"]["star"]
            entry["user_bid"] = {"price": 10.0}
            entry["interested"] = [USER]
            return {"player_name": "Sam Star", "seller_id": AI, "beaten": True, "required_price": 14.0}

        with patch("nba_gm_data.trade_market.user_offer_competition", side_effect=competition):
            read = offers.private_read(self.active, self.save, candidate(deal(["u1"])), USER, DAY)
        self.assertEqual(self.save, before)
        self.assertEqual(read["teams"][0]["market"], "Other teams are bidding for Sam Star.")
        self.assertIn(read["band"], {"close", "more"})          # a rival bid of 14 over a price of 10: -4

    def test_the_check_action_hides_his_numbers_and_never_writes(self):
        save = game()
        cand = candidate(deal(["u2"]))
        with patch.object(aa, "active_canonical", return_value=self.active), \
             patch.object(aa, "load_save", return_value=save), \
             patch.object(aa, "ensure_league_save_defaults", side_effect=lambda s, c: s), \
             patch.object(aa, "evaluate_trade", return_value=cand), \
             patch.object(aa, "enhance_trade_candidate", side_effect=lambda a, c, **kw: deepcopy(c)), \
             patch("nba_gm_data.front_office.office_hints", return_value={"lines": []}), \
             patch.object(aa, "write_save", side_effect=AssertionError("a check wrote the save")), \
             patch("nba_gm_data.trade_market.record_dealing", side_effect=AssertionError("a check counted as a dealing")):
            result = aa.dispatch_save_action("evaluate_trade", payload(["u2"], seed=7), Path("."), self.active, Path("unused.json"))
        theirs = next(e for e in result["evaluations"] if e["perspective_team_id"] == AI)
        for field in offers.HIDDEN_FIELDS + ("accepted", "decision"):
            self.assertNotIn(field, theirs)
        self.assertFalse(any("Net value" in r for r in theirs["decision_reasons"]))
        self.assertEqual(theirs["read"]["word"], result["private_read"]["word"])
        mine = next(e for e in result["evaluations"] if e["perspective_team_id"] == USER)
        self.assertEqual(mine["net_value"], 5.0)               # your own team's valuation stays
        self.assertNotIn("counter_offer", result)
        self.assertEqual(save, game())

    def test_a_person_run_partner_keeps_the_engine_evaluation(self):
        self.save["meta"]["human_team_ids"] = [AI]
        self.assertIsNone(offers.private_read(self.active, self.save, candidate(deal(["u1"])), USER, DAY))
        item = offers.hide_willingness(candidate(deal(["u1"])), {USER, AI}, keep_answer=False)
        self.assertIn("net_value", item["evaluations"][0])


class OfferTests(Patched):
    def test_a_good_offer_is_a_deal_on_the_table_and_a_dealing(self):
        result = self.offer(["u1"])
        self.assertEqual(result["status"], "open")
        talk = result["talk"]
        self.assertEqual((talk["kind"], talk["stage"], bool(talk["table"]["agreed"])), ("offer", "offer", True))
        self.assertEqual(self.last_words(result), "You have a deal.")
        self.assertEqual(talks.moves(talk), ["accept", "make_offer", "walk_away"])
        self.assertEqual(self.save["trade_market"]["dealings"][AI]["last_kind"], "offer")
        self.assertEqual(offers.entries(self.save, AI)[-1]["answer"], "yes")
        self.assertEqual(talks.talk_kind(self.save["user_trade_offers"][0], USER), "offer")

    def test_the_builder_names_players_and_the_offer_keeps_their_ids(self):
        named(self.active)
        builder = {"from_team": "USR", "to_team": "AIT", "from_assets": [{"kind": "player", "value": "Ann One"}],
                   "to_assets": [{"kind": "player", "value": "Sam Star"}], "pick_rules": []}
        result = offers.make_offer(self.active, self.save, builder, USER, DAY)
        self.assertEqual(self.last_words(result), "You have a deal.")
        self.assertEqual(offers.entries(self.save, AI)[-1]["players"], ["star", "u1"])
        # The inbox's trade summary reads each asset's label: a name, never empty.
        proposal = self.save["user_trade_offers"][0]["proposal"]
        self.assertEqual([a["label"] for a in proposal["from_assets"] + proposal["to_assets"]], ["Ann One", "Sam Star"])
        with self.assertRaises(offers.OfferError):
            offers.package_from_payload(self.active, {**builder, "to_assets": [{"kind": "player", "value": "Nobody"}]},
                                        USER)

    def test_one_open_offer_a_team_and_a_new_offer_replaces_the_table(self):
        self.offer(["u1"])
        again = self.offer(["u1", "u2"])
        self.assertEqual(len(self.save["user_trade_offers"]), 1)
        self.assertEqual([e["outcome"] for e in offers.entries(self.save, AI)], ["replaced", "open"])
        self.assertEqual(again["talk"]["table"]["from_assets"][1]["id"], "u2")

    def test_a_short_offer_is_turned_down_and_an_illegal_one_is_never_sent(self):
        result = self.offer(["u3"])
        self.assertEqual(result["talk"]["stage"], "build")
        self.assertEqual(self.last_words(result), "That doesn't work for us.")
        before = deepcopy(self.save)
        with patch.object(offers, "offer_candidate", return_value=candidate(deal(["u1"]), legal=False)):
            blocked = self.offer(["u1"])
        self.assertEqual(blocked["status"], "illegal")
        self.assertEqual(self.save, before)

    def test_a_final_offer_gets_yes_or_no(self):
        result = self.offer(["u3"], final_offer=True)
        self.assertEqual(result["status"], "over")
        self.assertIn("Talks on this deal are over", self.last_words(result))

    def test_too_many_offers_is_pressing(self):
        for give in (["u3"], ["u3"], ["u3"]):
            self.offer(give)
        self.assertEqual(standing(self.save, AI, DAY), 0.0)   # one plus the two asks his patience allows
        self.offer(["u3"])
        self.assertLess(standing(self.save, AI, DAY), 0.0)
        with patch.object(talks, "walk_out_chance", return_value=1.0):
            ended = self.offer(["u3"])
        self.assertEqual(ended["status"], "over")
        self.assertIn("moving on", self.last_words(ended))


    def test_a_three_team_offer_asks_only_the_computer_teams(self):
        # Playthrough Jan 15 2035 (WAS-TOR-NYK): both computer teams took it, but the deal's own all-teams flag also
        # counted your team's engine opinion, and the offer came back "That doesn't work for us."
        package = {"transfers": [
            {"from_team_id": USER, "to_team_id": AI, "assets": [spec("u1")]},
            {"from_team_id": AI, "to_team_id": USER, "assets": [spec("star")]},
            {"from_team_id": AI, "to_team_id": OTHER, "assets": [spec("role")]},
            {"from_team_id": OTHER, "to_team_id": USER, "assets": [spec("o1")]}]}
        self.active["players"].append({"id": "o1", "name": "Oz Other", "team_id": OTHER})
        words = patch.object(offers, "words", return_value=("u1", "star and o1"))   # the fixture's words are two-team
        words.start()
        self.addCleanup(words.stop)

        def three(yes_ai=True, yes_other=True):
            row = lambda team, yes: {"perspective_team_id": team, "net_value": 5.0 if yes else -5.0,
                                     "acceptance_threshold": 0.0, "deal_scale": 1.0, "accepted": yes,
                                     "decision_reasons": [] if yes else ["Net value -5.00 is below the required 0.00."]}
            return {"proposal": {"id": "m", **deepcopy(package)}, "legality": {"status": "legal", "issues": []},
                    "evaluations": [row(AI, yes_ai), row(OTHER, yes_other), row(USER, False)], "accepted_by_all": False}

        sent = {"transfers": [{"from_team_id": leg["from_team_id"], "to_team_id": leg["to_team_id"],
                               "assets": [{"kind": "player", "id": a["id"]} for a in leg["assets"]]}
                              for leg in package["transfers"]]}
        with patch.object(offers, "offer_candidate", return_value=three()):
            result = offers.make_offer(self.active, self.save, sent, USER, DAY)
        self.assertEqual(self.last_words(result), "You have a deal.")
        self.assertTrue(result["talk"]["table"]["agreed"])
        with patch.object(offers, "offer_candidate", return_value=three()):   # accepting it checks the same way
            self.assertTrue(offers.accept_check(self.active, self.save, result["talk"], result["talk"]["table"], USER,
                                                DAY, 7)[1])
        self.save["user_trade_offers"].clear()
        with patch.object(offers, "offer_candidate", return_value=three(yes_other=False)):
            refused = offers.make_offer(self.active, self.save, sent, USER, "2035-01-20")
        self.assertEqual(self.last_words(refused), "That doesn't work for OTH.")
        self.assertEqual(refused["status"], "over")


class MemoryTests(Patched):
    def withdrawn_yes(self):
        first = self.offer(["u1"])                            # price 10: he says yes
        offers.withdraw(self.active, self.save, first["offer"], first["talk"], DAY)
        first["offer"]["offer_context"]["status"] = "rejected_by_user"
        return first

    def test_going_backwards_at_once_costs_a_little_and_he_points_to_the_earlier_offer(self):
        self.withdrawn_yes()
        self.assertEqual(offers.entries(self.save, AI)[-1]["outcome"], "withdrawn")
        result = self.offer(["u2"])                           # price 3: his own check alone says yes
        self.assertIn("Earlier today you offered u1 for star, and we said yes. We're not going backwards.",
                      self.last_words(result))
        self.assertIn("We'd still do that one.", self.last_words(result))
        self.assertNotIn("memo", [line["who"] for line in result["talk"]["thread"]])   # said once, by him
        self.assertTrue(result["talk"]["table"]["counter"])   # the earlier deal is back on the table
        self.assertEqual(standing(self.save, AI, DAY), offers.MEMORY_GM)
        read = offers.private_read(self.active, self.save, candidate(deal(["u2"])), USER, DAY)
        self.assertEqual(read["teams"][0]["memory"], "He remembers a better offer you made.")
        self.assertIn(read["band"], {"more", "close"})        # 3 against a floor of 5: -2

    def test_the_same_offer_again_or_a_small_step_down_is_fine(self):
        self.withdrawn_yes()
        self.assertEqual(self.last_words(self.offer(["u1"])), "You have a deal.")
        check = offers.memory_check(self.active, self.save, AI, USER, deal(["u2"]), 6.0, 1.0, DAY)
        self.assertFalse(check["worse"])                       # 6 is within MATERIAL of 10

    def test_an_injury_a_trade_or_signing_time_or_another_player_waive_it(self):
        self.withdrawn_yes()
        worse = deal(["u2"])
        self.assertTrue(offers.memory_check(self.active, self.save, AI, USER, worse, 3.0, 1.0, DAY)["worse"])
        later = offers.memory_check(self.active, self.save, AI, USER, worse, 3.0, 1.0, "2034-12-26")
        self.assertAlmostEqual(later["strength"], 20 / 23, places=3)
        self.assertTrue(later["worse"])                        # 10 days: weaker, still there
        self.assertFalse(offers.memory_check(self.active, self.save, AI, USER, worse, 3.0, 1.0, "2035-01-06")["worse"])
        self.assertIsNone(offers.memory_check(self.active, self.save, AI, USER, worse, 3.0, 1.0, "2035-01-15"))
        hurt = deepcopy(self.save)
        hurt["injury_events"] = [{"player_id": "star", "start_date": "2034-12-17", "return_date": "2035-01-20"}]
        self.assertIsNone(offers.memory_check(self.active, hurt, AI, USER, worse, 3.0, 1.0, "2034-12-18"))
        traded = deepcopy(self.save)
        traded["transaction_logs"] = [{"date": "2034-12-17", "transaction_type": "trade", "teams": [AI, OTHER]}]
        self.assertIsNone(offers.memory_check(self.active, traded, AI, USER, worse, 3.0, 1.0, "2034-12-18"))
        signed = deepcopy(self.save)
        signed["transaction_logs"] = [{"date": "2034-12-17", "transaction_type": "free_agent_signing", "teams": [USER]}]
        self.assertIsNone(offers.memory_check(self.active, signed, AI, USER, worse, 3.0, 1.0, "2034-12-18"))
        self.assertIsNone(offers.memory_check(self.active, self.save, AI, USER, deal(["u3"], get="role"), -30.0, 1.0, DAY))
        result = self.offer(["u2"], get="role")                # a genuinely different deal: a plain answer
        self.assertEqual(self.last_words(result), "You have a deal.")

    def test_deadline_week_and_a_new_gm_change_it(self):
        self.save["general_managers"] = {"teams": {AI: "gm_old", USER: "gm_user"}, "people": {}}
        self.withdrawn_yes()
        self.assertEqual(offers.entries(self.save, AI)[-1]["gm"], "gm_old")
        with patch.object(talks, "deadline_week", side_effect=lambda day: str(day) >= "2034-12-17"):
            check = offers.memory_check(self.active, self.save, AI, USER, deal(["u2"]), 3.0, 1.0, "2034-12-17")
        self.assertEqual((check["strength"], check["why"]), (0.5, "deadline"))
        self.assertFalse(check["worse"])                       # 10 - 5 / 0.5 = 0: an offer at 3 is fine now
        self.save["general_managers"]["teams"][AI] = "gm_new"
        self.assertEqual(offers.entries(self.save, AI), [])

    def test_a_completed_trade_is_not_held_against_you(self):
        first = self.offer(["u1"])
        offers.done(self.save, first["talk"])
        self.assertIsNone(offers.memory_check(self.active, self.save, AI, USER, deal(["u2"]), 3.0, 1.0, DAY))

    def test_his_counter_is_remembered_and_said_in_a_new_talk(self):
        self.withdrawn_yes()
        lines = offers.history_lines(self.active, self.save, AI, USER, "2034-12-30")
        self.assertEqual(lines, ["Two weeks ago you offered u1 for star; he said yes, and you withdrew it."])
        new = offers.make_offer(self.active, self.save, payload(["u1", "u2"]), USER, "2034-12-30")
        self.assertEqual(new["talk"]["thread"][0]["who"], "memo")

    def test_a_package_in_a_talk_he_started_is_remembered_too(self):
        offer = {"proposal": {"id": "t1", "from_team_id": AI, "to_team_id": USER, "from_assets": [spec("star")],
                              "to_assets": [spec("u1")]}, "offer_context": {"status": "pending_user_review"}}
        talk = {"kind": "sell", "partner_id": AI, "subject_id": "star", "stage": "offer", "table": None, "thread": []}
        package = {"from_team_id": AI, "to_team_id": USER, "from_assets": [spec("star")], "to_assets": [spec("u1")]}

        def answered(active, save, row, tk, extra, user, today, seen=None):
            seen["candidate"] = candidate(deal(["u1"]))
            tk["table"] = {**package, "agreed": True}
            return None

        with patch.object(talks, "your_package", return_value=package), patch.object(talks, "_your_offer", side_effect=answered):
            talks._talk_offer(self.active, self.save, offer, talk, {"send": [], "receive": []}, USER, DAY)
        entry = offers.entries(self.save, AI)[-1]
        self.assertEqual((entry["answer"], entry["piece"]), ("yes", "star"))
        self.assertEqual(talk["table"]["memory_n"], entry["n"])


if __name__ == "__main__":
    unittest.main()
