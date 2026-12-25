"""TRADE-ANYTHING-ELSE (docs/agents/tasks/trade-anything-else.md).

User, 2026-12-11: "if I want to trade Justin Champagnie and I am offered back Jamal Shead and a second-round pick, but
I'm not that interested in Jamal Shead, I could say, close, but I'm not interested in Jamal Shead. Do you have anything
else? ... show also offers that are not legal but good on value ... we would agree to this, but it's not legal ... Make
sure those changes don't just swap picks for different years."

1. "Anything else?": the team answers with a different legal package it values about the same (``trade_alternatives``),
   never the same package with a pick moved to another year or swapped for an equal one, or says plainly it has
   nothing else. In talks each ask costs one of the office's asks for more; after its final offer it is pressing.
2. Near-legal offers in the Trade Finder (``trade_near_legal``): good on value, breaking a rule the user can fix, each
   rule named in plain words, kept apart from the legal offers and never acceptable as they stand."""
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import trade_alternatives as alt
from nba_gm_data import trade_near_legal as near
from nba_gm_data import trade_talks as talks

from tests.test_trade_talks import AI, USER, active, offer, opener

ROOT = Path(__file__).resolve().parents[1]
YOURS = [{"kind": "player", "id": "u1", "label": "Ann Guard"}]
WING = {"kind": "player", "id": "a1", "label": "Dee Wing"}
BIG = {"kind": "player", "id": "a2", "label": "Eli Big"}
GUARD = {"kind": "player", "id": "a3", "label": "Fay Guard"}
R2_2028 = {"kind": "pick", "id": "pick_ai_2028_2", "label": "2028 R2"}
R2_2029 = {"kind": "pick", "id": "pick_ai_2029_2", "label": "2029 R2"}
R2_OTHER = {"kind": "pick", "id": "pick_oth_2030_2", "label": "2030 R2 OTH"}
R1_2029 = {"kind": "pick", "id": "pick_ai_2029_1", "label": "2029 R1"}


def league():
    canonical = active()
    canonical["players"] += [{"id": "a2", "name": "Eli Big", "team_id": AI}, {"id": "a3", "name": "Fay Guard", "team_id": AI}]
    canonical["draft_picks"] = [
        {"id": "pick_ai_2028_2", "season": "2028", "round": 2, "current_owner_team_id": AI},
        {"id": "pick_ai_2029_2", "season": "2029", "round": 2, "current_owner_team_id": AI},
        {"id": "pick_oth_2030_2", "season": "2030", "round": 2, "current_owner_team_id": AI},
        {"id": "pick_ai_2029_1", "season": "2029", "round": 1, "current_owner_team_id": AI},
    ]
    return canonical


def candidate(cid, theirs, *, price, user_net, yours=None, accepted=True, legal=True):
    """A two-team deal the user sends ``yours`` in and the AI team ``theirs``, with the AI's price over its threshold."""
    return {"proposal": {"id": cid, "from_team_id": USER, "to_team_id": AI, "from_assets": deepcopy(yours or YOURS),
                         "to_assets": deepcopy(theirs)},
            "legality": {"status": "legal" if legal else "illegal", "issues": [], "manual_review": []},
            # As the engine does: a deal that breaks a rule is never accepted, whatever its value.
            "evaluations": [{"perspective_team_id": AI, "net_value": price, "acceptance_threshold": 0.0,
                             "accepted": accepted and legal},
                            {"perspective_team_id": USER, "net_value": user_net}]}


def ids(assets):
    return sorted(a["id"] for a in assets)


class DifferentPackageTests(unittest.TestCase):
    """What counts as 'something else'."""

    def test_a_marked_second_rules_out_every_new_second_but_not_a_first(self):
        canonical = league()
        rule = alt.exclusion(canonical, [WING, R2_2028], ["pick_ai_2028_2"])
        self.assertEqual(rule["rounds"], ["pick:2"])
        self.assertTrue(alt.breaks_rule(canonical, [WING, R2_2029], rule))   # the same pick, another year
        self.assertTrue(alt.breaks_rule(canonical, [WING, R2_OTHER], rule))  # another team's second
        self.assertFalse(alt.breaks_rule(canonical, [WING, R1_2029], rule))  # a different kind of asset
        self.assertEqual(alt.excluded_pick_ids(canonical, AI, rule),
                         {"pick_ai_2028_2", "pick_ai_2029_2", "pick_oth_2030_2"})

    def test_a_second_the_user_kept_may_stay_when_the_player_is_marked(self):
        canonical = league()
        first = alt.exclusion(canonical, [WING, R2_2028], ["a1"])
        self.assertEqual(first["rounds"], [])
        self.assertFalse(alt.breaks_rule(canonical, [BIG, R2_2028], first))
        # Then the second is marked too: a pick kept earlier and now marked is out, and so is every other second.
        second = alt.exclusion(canonical, [BIG, R2_2028], ["pick_ai_2028_2"], first)
        self.assertEqual(second["ids"], ["a1", "pick_ai_2028_2"])
        self.assertTrue(alt.breaks_rule(canonical, [GUARD, R2_2029], second))
        self.assertTrue(alt.breaks_rule(canonical, [WING], second))  # the first ask still holds

    def test_a_package_needs_a_new_piece(self):
        canonical = league()
        rule = alt.exclusion(canonical, [WING, BIG], ["a1"])
        self.assertFalse(alt.genuinely_different(canonical, [BIG], [WING, BIG], rule))  # only the marked one dropped
        self.assertTrue(alt.genuinely_different(canonical, [BIG, GUARD], [WING, BIG], rule))


class NearestTests(unittest.TestCase):
    """The team answers with the package it values most like the one on the table; never a free upgrade."""

    def rows(self, *cands, yours=None):
        return [{"price": alt.price(c, AI), "user_net": alt.user_net(c, USER), "item": c,
                 "theirs": alt.side_assets(c["proposal"], AI), "yours": alt.side_assets(c["proposal"], USER)}
                for c in cands]

    def pick(self, original, *cands):
        canonical = league()
        theirs = alt.side_assets(original["proposal"], AI)
        rule = alt.exclusion(canonical, theirs, ["a1"])
        row = alt.nearest(canonical, self.rows(*cands), theirs=theirs, yours=YOURS, base_price=alt.price(original, AI),
                          base_user=alt.user_net(original, USER), width=alt.band(original, AI), rule=rule)
        return row["item"]["proposal"]["id"] if row else None

    def test_the_nearest_value_wins_and_the_band_holds_both_ways(self):
        original = candidate("o", [WING], price=10.0, user_net=2.0)
        self.assertEqual(self.pick(original,
                                   candidate("far", [GUARD], price=1.0, user_net=3.0),          # the team values it 9 less
                                   candidate("free", [GUARD, R1_2029], price=8.0, user_net=12.0),  # 10 better for you
                                   candidate("near", [BIG], price=8.5, user_net=1.0),
                                   candidate("nearer", [BIG, GUARD], price=9.5, user_net=0.0)),
                         "nearer")

    def test_much_worse_for_the_user_is_not_an_answer(self):
        original = candidate("o", [WING], price=10.0, user_net=2.0)
        self.assertIsNone(self.pick(original, candidate("bad", [BIG], price=10.0, user_net=2.0 - 1.6 * alt.ALT_BAND)))
        self.assertEqual(self.pick(original, candidate("ok", [BIG], price=10.0, user_net=2.0 - 1.4 * alt.ALT_BAND)), "ok")

    def test_the_users_side_stays_as_it_was(self):
        original = candidate("o", [WING], price=10.0, user_net=2.0)
        more = YOURS + [{"kind": "player", "id": "u2", "label": "Bo Guard"}]
        self.assertIsNone(self.pick(original, candidate("asks_more", [BIG], price=10.0, user_net=2.0, yours=more)))

    def test_never_the_same_players_with_a_pick_year_moved(self):
        canonical = league()
        original = candidate("o", [WING, R2_2028], price=10.0, user_net=2.0)
        theirs = alt.side_assets(original["proposal"], AI)
        rule = alt.exclusion(canonical, theirs, ["pick_ai_2028_2"])
        rows = self.rows(candidate("year", [WING, R2_2029], price=10.0, user_net=2.0),
                         candidate("other_second", [WING, R2_OTHER], price=10.0, user_net=2.0))
        self.assertIsNone(alt.nearest(canonical, rows, theirs=theirs, yours=YOURS, base_price=10.0, base_user=2.0,
                                      width=alt.band(original, AI), rule=rule))


class FinderAlternativeTests(unittest.TestCase):
    def test_found_answer_keeps_the_first_packages_value_for_the_next_ask(self):
        canonical = league()
        original = candidate("o", [WING], price=10.0, user_net=2.0)
        options = [candidate("x", [BIG], price=9.0, user_net=2.5)]
        with patch.object(alt, "search", return_value=options) as search, \
                patch("nba_gm_data.transactions.prepare_ai_trade_candidate", side_effect=lambda c, cand, **k: deepcopy(cand)):
            found = alt.finder_alternative(canonical, original, ["a1"], USER)
            self.assertEqual(found["status"], "found")
            self.assertEqual(ids(alt.side_assets(found["candidate"]["proposal"], AI)), ["a2"])
            self.assertEqual(search.call_args.args[4]["ids"], ["a1"])  # the search leaves the marked piece out
            # Asking again: the rule grows and the yardstick is still the first package (price 10), not this one.
            search.return_value = [candidate("y", [GUARD], price=10.0 - alt.ALT_BAND - 0.5, user_net=2.0)]
            again = alt.finder_alternative(canonical, found["candidate"], ["a2"], USER)
            self.assertEqual(search.call_args.args[4]["ids"], ["a1", "a2"])
            self.assertEqual(again["status"], "none")
            self.assertEqual(again["text"], "AIT doesn't have anything else that works for them at that value.")

    def test_nothing_marked_or_a_piece_outside_the_deal_is_refused(self):
        canonical = league()
        with self.assertRaises(ValueError):
            alt.finder_alternative(canonical, candidate("o", [WING], price=1.0, user_net=1.0), [], USER)
        multi = candidate("m", [WING], price=1.0, user_net=1.0)
        multi["proposal"]["transfers"] = [{"from_team_id": USER, "to_team_id": AI, "assets": YOURS}]
        with self.assertRaises(ValueError):
            alt.finder_alternative(canonical, multi, ["a1"], USER)  # not in this deal


class TalkTests(unittest.TestCase):
    """'Anything else?' in trade talks costs an ask; within patience it is free, after the final offer it is pressing."""

    def table(self, asks_left=2, final=False):
        talk = opener()
        talk.update(stage="offer", chosen="u1", asks_left=asks_left, final=final, presses=0,
                    ladder=[talks._package(candidate("o", [WING, R2_2028], price=10.0, user_net=2.0), AI, USER)])
        row = offer()
        row["talk"] = talk
        return row

    def run_ask(self, row, unwanted, options):
        save = {"meta": {"user_team_id": USER}}
        with patch.object(alt, "search", return_value=options), \
                patch.object(talks, "_walks_out", return_value=False), patch.object(talks, "_holds", return_value=False):
            talks.act(league(), save, row, "anything_else", {"unwanted": unwanted}, USER, "2027-01-20")
        return save, row["talk"]

    def test_a_different_package_of_about_the_same_value(self):
        row = self.table()
        options = [candidate("x", [BIG, R2_2028], price=9.0, user_net=2.4),
                   candidate("y", [BIG, R2_2028, R1_2029], price=4.0, user_net=7.0)]
        _, talk = self.run_ask(row, ["a1"], options)
        self.assertEqual(talk["asks_left"], 1)
        self.assertFalse(talk["final"])
        self.assertEqual(ids(talks._sides(talks.current_package(talk), AI)[0]), ["a2", "pick_ai_2028_2"])
        self.assertEqual(talk["thread"][-2]["text"], "Close, but we're not interested in Dee Wing. Do you have anything else?")
        self.assertTrue(talk["thread"][-1]["text"].startswith("Without Dee Wing, we could do"))
        self.assertIn("anything_else", talks.moves(talk))
        # Asking for more afterwards moves along packages without the marked piece.
        self.assertTrue(all(not alt.breaks_rule(league(), talks._sides(p, AI)[0], talk["unwanted"]) for p in talk["ladder"]))

    def test_a_pick_year_swap_is_not_something_else(self):
        row = self.table()
        options = [candidate("year", [WING, R2_2029], price=10.0, user_net=2.0)]
        _, talk = self.run_ask(row, ["pick_ai_2028_2"], options)
        self.assertEqual(talk["thread"][-1]["text"], "We don't have anything else that works for us at that value. "
                                                     "Our offer stands.")
        self.assertEqual(ids(talks._sides(talks.current_package(talk), AI)[0]), ["a1", "pick_ai_2028_2"])
        self.assertEqual(talk["asks_left"], 1)  # an honest no still used an ask

    def test_the_last_ask_makes_the_offer_final_and_then_asking_is_pressing(self):
        row = self.table(asks_left=1)
        save, talk = self.run_ask(row, ["a1"], [])
        self.assertTrue(talk["final"])
        self.assertIn("That offer is our best.", talk["thread"][-1]["text"])
        from nba_gm_data import trade_standing as standing
        with patch.object(standing, "change") as change:
            save, talk = self.run_ask(row, ["a1"], [])
        self.assertEqual(talk["presses"], 1)
        # Pressing costs standing with that GM and among the league's GMs.
        change.assert_called_once()
        self.assertEqual(change.call_args.kwargs["gm"], standing.PRESS_GM)
        self.assertEqual(change.call_args.kwargs["league"], standing.PRESS_LEAGUE)

    def test_only_pieces_they_send_and_not_on_a_counter(self):
        # Buying (ANYTHING-ELSE-EVERYWHERE, tests/test_anything_else_everywhere.py) you rule out your own pieces;
        # here, selling, only what comes back. Your own package or its counter to it is not asked about.
        row = self.table()
        row["talk"]["table"] = {"agreed": True}
        self.assertNotIn("anything_else", talks.moves(row["talk"]))
        with self.assertRaises(talks.TalkError):
            self.run_ask(row, ["a1"], [])
        row = self.table()
        with self.assertRaises(talks.TalkError):
            self.run_ask(row, ["u1"], [])  # your own player is not theirs to replace


class NearLegalWordsTests(unittest.TestCase):
    """Each near-legal offer names the rule it breaks in plain words; rules the user can't fix are never shown."""

    def setUp(self):
        self.canonical = league()
        self.canonical["teams"].append({"id": "team_bos", "abbrev": "BOS"})

    def words(self, issue):
        rule = near.rule_of(self.canonical, issue, USER, "2027-01-20")
        return rule and rule["text"]

    def test_the_fixable_rules(self):
        self.assertEqual(self.words("USR incoming salary exceeds practical matching tolerance."),
                         "Salaries don't match: you would take in too much salary.")
        self.assertEqual(self.words("BOS would be over the second apron, so it can't take back more salary than it sends."),
                         "It would put BOS over the apron.")
        self.assertEqual(self.words("USR is hard-capped at $195.9M this season."),
                         "You are hard-capped this season ($195.9M): this goes over it.")
        self.assertEqual(self.words("BOS would exceed temporary roster hard maximum 15."), "BOS would have too many players.")
        self.assertEqual(self.words("USR would fall below roster minimum 13."), "You would have too few players.")
        self.assertEqual(self.words("BOS trips simple Stepien guardrail by trading consecutive firsts."),
                         "BOS would have no first-round pick in back-to-back years.")
        self.assertEqual(self.words("Ann Guard signed recently and cannot be traded until Dec. 1."),
                         "Ann Guard signed recently and can't be traded yet.")

    def test_rules_that_are_not_shown(self):
        unfixable = ["Player p9 is not on BOS's roster.", "LeBron James cannot be traded.",
                     "USR's swap right ties the 2029 R1 picks of BOS and AIT."]
        for issue in unfixable:
            self.assertIsNone(near.rule_of(self.canonical, issue, USER, "2027-01-20"), issue)
        self.assertIsNone(near.rules_of(self.canonical, ["USR incoming salary exceeds practical matching tolerance.",
                                                         unfixable[0]], USER, "2027-01-20"))

    def test_same_players_as_a_legal_offer_is_the_same_offer(self):
        legal = candidate("l", [WING, R2_2028], price=5.0, user_net=1.0)
        padded = candidate("p", [WING, R2_2029, R1_2029], price=5.0, user_net=1.0, legal=False)
        other = candidate("q", [BIG], price=5.0, user_net=1.0, legal=False)
        self.assertEqual(near.shape(legal, USER), near.shape(padded, USER))
        self.assertNotEqual(near.shape(legal, USER), near.shape(other, USER))


class FinderReportTests(unittest.TestCase):
    def test_near_legal_offers_are_never_marked_as_offers_you_can_take(self):
        from nba_gm_data import app_actions
        row = candidate("n", [WING], price=5.0, user_net=1.0, legal=False)
        row["near_legal"] = {"team_id": AI, "rules": [{"kind": "salary", "text": "Salaries don't match."}]}
        report = {"candidates": [], "near_legal": [row]}
        with patch.object(app_actions, "load_save", return_value={"meta": {"user_team_id": USER}}), \
                patch.object(app_actions, "ensure_league_save_defaults", side_effect=lambda s, c: s), \
                patch.object(app_actions, "trade_presentation_context", return_value={}), \
                patch.object(app_actions, "enhance_trade_candidate", side_effect=lambda c, cand, **k: cand):
            out = app_actions.enhance_trade_finder_report({}, report, Path("x.json"))
        self.assertEqual(len(out["near_legal"]), 1)
        self.assertNotIn("offer_context", out["near_legal"][0])
        self.assertIsNone(app_actions.accept_trade_finder_offer(deepcopy(out["near_legal"][0]), USER))
        # Even one whose evaluation says yes is refused as a finder offer: it breaks a rule as it stands.
        forced = deepcopy(out["near_legal"][0])
        forced["evaluations"][0]["accepted"] = True
        self.assertIsNone(app_actions.accept_trade_finder_offer(forced, USER))


class UnavailableFromTests(unittest.TestCase):
    """UI notes Dec 11, "say when he can be moved": the finder names the day a held player can be traded."""

    def test_the_screens_value_specs_find_the_held_player(self):
        from nba_gm_data import app_actions
        league = {"players": [{"id": "p1", "name": "Ann Guard"}, {"id": "p2", "name": "Bo Wing"}]}
        specs = [{"kind": "player", "value": "p1"}, {"kind": "player", "value": "p2"}, {"kind": "pick", "value": "x"}]
        with patch("nba_gm_data.trade_finance_search.unavailable_players", return_value=frozenset({"p1"})), \
                patch("nba_gm_data.trade_near_legal.tradable_from", return_value="2027-02-12"):
            self.assertEqual(app_actions.trade_finder_unavailable_from(league, specs, "2027-02-02"),
                             [{"name": "Ann Guard", "date": "2027-02-12"}])
            # By name (older screens) and by id (engine callers) too, each player once.
            by_name = [{"kind": "player", "value": "Ann Guard"}, {"kind": "player", "id": "p1"}]
            self.assertEqual(app_actions.trade_finder_unavailable_from(league, by_name, "2027-02-02"),
                             [{"name": "Ann Guard", "date": "2027-02-12"}])


class LeagueTests(unittest.TestCase):
    """End to end on the new-save league: Washington shopping Khris Middleton (one finder search, shared)."""

    @classmethod
    def setUpClass(cls):
        from nba_gm_data.app_actions import load_app_canonical
        from nba_gm_data.transactions import find_trade_for_assets, resolve_player, with_transaction_context
        cls.league = with_transaction_context(load_app_canonical(ROOT))
        cls.user = next(t for t in cls.league["teams"] if t["abbrev"] == "WAS")
        cls.league["_human_team_ids"] = [cls.user["id"]]
        player = resolve_player(cls.league, "Khris Middleton")
        cls.report = find_trade_for_assets(cls.league, "WAS", [{"kind": "player", "value": player["id"]}], "WAS",
                                           limit=12, seed=7, near_legal=True)

    def test_anything_else_is_a_different_legal_package_of_similar_value_or_a_plain_no(self):
        found = 0
        for original in [c for c in self.report["candidates"] if not c["proposal"].get("transfers")][:6]:
            proposal = original["proposal"]
            partner = proposal["to_team_id"] if proposal["from_team_id"] == self.user["id"] else proposal["from_team_id"]
            theirs = alt.side_assets(proposal, partner)
            answer = alt.finder_alternative(self.league, original, [theirs[0]["id"]], self.user["id"])
            if answer["status"] == "none":
                self.assertIn("doesn't have anything else that works for them at that value", answer["text"])
                continue
            found += 1
            new = answer["candidate"]
            new_theirs = alt.side_assets(new["proposal"], partner)
            self.assertTrue(alt.accepted(new, partner))  # legal, and the team's own check says yes
            self.assertFalse(alt.breaks_rule(self.league, new_theirs, answer["rule"]))
            self.assertNotIn(theirs[0]["id"], ids(new_theirs))
            self.assertTrue(set(ids(new_theirs)) - set(ids(theirs)), "something new comes back")
            self.assertEqual(ids(alt.side_assets(new["proposal"], self.user["id"])),
                             ids(alt.side_assets(proposal, self.user["id"])))
            self.assertLessEqual(abs(alt.price(new, partner) - alt.price(original, partner)), alt.band(original, partner))
            # Never the same players with a pick of the marked pick's round from another year or team.
            marked_round = alt.asset_round(self.league, theirs[0])
            if marked_round:
                self.assertFalse(any(alt.asset_round(self.league, a) == marked_round for a in new_theirs
                                     if a["id"] not in {x["id"] for x in theirs}))
        self.assertGreaterEqual(found, 1, "some team should have something else")

    def test_near_legal_offers_name_a_rule_they_really_break(self):
        report = self.report
        offers = report.get("near_legal") or []
        self.assertTrue(offers)
        legal_shapes = {near.shape(c, self.user["id"]) for c in report["candidates"]}
        for row in offers:
            self.assertEqual(row["legality"]["status"], "illegal")
            issues = row["legality"]["issues"]
            self.assertTrue(row["near_legal"]["rules"])
            self.assertEqual(len(row["near_legal"]["rules"]), len(issues))
            for issue, rule in zip(issues, row["near_legal"]["rules"]):
                self.assertEqual(near.rule_kind(issue), rule["kind"])
            self.assertNotIn(near.shape(row, self.user["id"]), legal_shapes)
            self.assertNotEqual((row.get("offer_context") or {}).get("source"), "trade_finder")
            self.assertGreaterEqual(row["near_legal"]["price"], 0.0)  # the team would take it if it were legal


if __name__ == "__main__":
    unittest.main()
