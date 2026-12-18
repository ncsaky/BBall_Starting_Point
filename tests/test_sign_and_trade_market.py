"""Pass 7.2: a sign-and-trade is one more offer in the market. The player weighs it against the other bids and the day,
the sending team against losing him for nothing, an AI receiving team against its own reasons; your proposals and the
computer teams' go through the same test (sign_and_trade.ai_answer)."""
from __future__ import annotations

import copy
import json
import unittest
from unittest.mock import patch

from nba_gm_data import app_actions, play, trade_offers
from nba_gm_data import sign_and_trade as snt
from nba_gm_data.transactions import with_transaction_context

from tests.test_roster_edge import EXPIRING, SEASON, SignAndTrade, player, roster


def market(*, day: int = 3, ask: float = 20.0, filler: float = 11e6, filler_minutes: float = 19.0,
           receiver_payroll: float = 185e6):
    """Sender "s" holds the rights; "r" is over the cap with one bench contract (r_13) to send back; "q" is a third
    team with room. The free agent asks ``ask`` million."""
    league, save = SignAndTrade().world(receiver_payroll=receiver_payroll)
    league["meta"] = {"current_date": "2027-07-03", "active_season": SEASON}   # as a loaded save has it
    others, contracts = roster("q", 140e6, 12)
    league["teams"].append({"id": "q", "abbrev": "Q"})
    league["players"] += others
    league["contracts"] += contracts
    for i in range(6, 13):
        player(league, f"r_{i}")["minutes_projection"] = 21   # r_13 is the only bench player "r" can send
    player(league, "r_13")["minutes_projection"] = filler_minutes
    next(c for c in league["contracts"] if c["player_id"] == "r_13")["seasons"][0].update(salary=filler,
                                                                                          guaranteed_salary=filler)
    league["draft_picks"] = [{"id": f"{t}_2nd", "original_team_id": t, "current_owner_team_id": t, "round": 2,
                              "season": "2028"} for t in ("r", "q", "s")]
    save["free_agency_state"] = {"status": "active", "day": day, "day_count": 5, "season": EXPIRING,
                                 "player_asks_millions": {"fa": ask}}
    save["free_agent_offers"] = []
    return league, save


def bid(league, save, team_id: str, aav: float, years: int = 4) -> dict:
    """A rival's offer, scored the way the market scores one."""
    fa = player(league, "fa")
    team = next(t for t in league["teams"] if t["id"] == team_id)
    ask = save["free_agency_state"]["player_asks_millions"]["fa"]
    context = play.free_agency_offer_context_score(league, save, fa, team, years, "ai")["context_score"]
    offer = {"id": f"bid_{team_id}", "player_id": "fa", "team_id": team_id, "aav_millions": aav, "years": years,
             "status": "active", "source": "ai",
             "interest_score": play.offer_interest_score(aav, ask, years, play.free_agency_preferred_years(fa, ask, save),
                                                         context)}
    save["free_agent_offers"].append(offer)
    return offer


def deal(league, save, salary: float, years: int = 3, *, receiver: str = "r", outgoing=("r_13",), picks=("r_2nd",)):
    active = with_transaction_context(league)
    terms = snt.quote(active, save, player(active, "fa"), "s", receiver, salary * 1e6, years,
                      outgoing_ids=list(outgoing), pick_ids=list(picks))
    assert terms["ok"], terms["problems"]
    return active, terms


class PlayerDecides(unittest.TestCase):
    def test_a_much_stronger_rival_offer_beats_the_sign_and_trade_and_stays_open(self):
        league, save = market(ask=15.0)
        rival = bid(league, save, "q", 25.0)
        active, terms = deal(league, save, 15.0)
        answer = snt.ai_answer(active, save, terms, "r")
        self.assertEqual((answer["ok"], answer["who"]), (False, "player"))
        self.assertIn("likes Q's offer better", answer["reason"])
        self.assertNotRegex(answer["reason"], r"\$|\d")   # neither the rival's salary nor its length
        self.assertEqual(rival["status"], "active")

    def test_he_takes_less_to_join_the_team_he_prefers(self):
        league, save = market(ask=20.0)
        save["team_records"] = {"r": {"wins": 62, "losses": 20}, "q": {"wins": 17, "losses": 65}}
        bid(league, save, "q", 20.5)
        active, terms = deal(league, save, 20.0, 4)
        self.assertEqual(snt.player_answer(active, save, terms), {"ok": True, "who": "", "reason": ""})
        # The preference is what does it: with the records swapped he takes the richer offer.
        save["team_records"] = {"r": {"wins": 17, "losses": 65}, "q": {"wins": 62, "losses": 20}}
        save["free_agent_offers"] = []
        bid(league, save, "q", 20.5)
        self.assertIn("Q's offer", snt.player_answer(active, save, terms)["reason"])

    def test_the_first_day_of_free_agency_is_too_soon_for_his_asking_price(self):
        league, save = market(day=1)
        active, terms = deal(league, save, 20.0)
        answer = snt.ai_answer(active, save, terms, "r")
        self.assertEqual(answer["who"], "player")
        self.assertIn("day 1", answer["reason"])
        self.assertNotRegex(answer["reason"], r"\$")   # no price he would take is given away
        save["free_agency_state"]["day"] = 5
        self.assertTrue(snt.player_answer(active, save, terms)["ok"])

    def test_exploring_changes_nothing(self):
        league, save = market()
        bid(league, save, "q", 21.0)
        active, terms = deal(league, save, 20.0)
        snt.ai_answer(active, save, terms, "r")     # first call may fill the friendships record
        before = copy.deepcopy(save)
        snt.ai_answer(active, save, terms, "r")
        snt.user_options(active, save, player(active, "fa"), "r")
        snt.user_options(active, save, player(active, "fa"), "s")
        self.assertEqual(save, before)


class SendingTeamDecides(unittest.TestCase):
    def test_a_second_round_pick_is_enough_for_a_player_it_is_losing(self):
        league, save = market(receiver_payroll=130e6)
        active, terms = deal(league, save, 20.0, outgoing=())
        self.assertEqual(snt.ai_answer(active, save, terms, "r"), {"ok": True, "who": "", "reason": "Everyone agrees."})

    def test_it_asks_for_something_and_takes_cash_only_from_a_team_with_no_pick(self):
        league, save = market(receiver_payroll=130e6)
        active, terms = deal(league, save, 20.0, outgoing=(), picks=())
        self.assertIn("add a pick", snt.sender_answer(active, save, terms)["reason"])
        with patch.object(snt, "second_round_pick", return_value=None):
            self.assertTrue(snt.sender_answer(active, save, terms)["ok"])

    def test_it_will_not_take_on_expensive_bench_salary(self):
        league, save = market(filler=18e6, filler_minutes=4.0)
        active, terms = deal(league, save, 20.0)
        self.assertLess(snt.return_value(active, terms), 0)
        answer = snt.ai_answer(active, save, terms, "r")
        self.assertEqual(answer["who"], "sender")
        self.assertIn("won't take on that salary", answer["reason"])
        # Its own general manager may still choose to.
        self.assertTrue(snt.ai_answer(active, save, terms, "s")["who"] != "sender")

    def test_it_keeps_a_player_it_is_bidding_for(self):
        league, save = market()
        bid(league, save, "s", 16.0)
        active, terms = deal(league, save, 20.0)
        self.assertIn("still trying", snt.ai_answer(active, save, terms, "r")["reason"])


    def test_restricted_free_agents_and_signed_offer_sheets(self):
        league, save = market()
        active, terms = deal(league, save, 20.0)
        save["offseason_decisions"] = {}
        with patch("nba_gm_data.offseason_decisions.restricted_player_ids", return_value={"fa": "s"}):
            self.assertIn("match any offer", snt.sender_answer(active, save, terms)["reason"])
        save["offseason_decisions"] = {"offer_sheets": {"o": {"status": "pending", "player_id": "fa"}}}
        again = snt.quote(active, save, player(active, "fa"), "s", "r", 20e6, 3, outgoing_ids=["r_13"])
        self.assertTrue(any("offer sheet" in p for p in again["problems"]))


class ReceivingTeamDecides(unittest.TestCase):
    def test_it_will_not_give_up_assets_for_a_player_it_can_sign_outright(self):
        league, save = market(receiver_payroll=100e6)
        active, terms = deal(league, save, 20.0, outgoing=())
        self.assertIn("outright", snt.receiver_answer(active, save, terms)["reason"])

    def test_it_needs_to_be_pursuing_him_and_has_a_top_price(self):
        league, save = market()
        active, terms = deal(league, save, 20.0)
        with patch.object(snt, "suitor_ids", return_value=["q"]):
            self.assertIn("isn't pursuing", snt.receiver_answer(active, save, terms)["reason"])
        league, save = market(filler=17.6e6)
        active, terms = deal(league, save, 25.0)
        self.assertIn("won't pay", snt.receiver_answer(active, save, terms)["reason"])


class ComputerTeams(unittest.TestCase):
    """The same conditions, with no user involved (sign_and_trade.ai_pass)."""

    def run_pass(self, league, save):
        with patch.dict(snt.RULES, {"agree_rate": 1.01}):
            return snt.ai_pass(with_transaction_context(league), save, "2027-07-03", seed=17, day_key="day3")

    def test_a_competitive_sign_and_trade_goes_through(self):
        league, save = market()
        rival = bid(league, save, "q", 17.0)
        done = self.run_pass(league, save)
        self.assertEqual([(d["sender"], d["receiver"]) for d in done], [("s", "r")])
        self.assertEqual(save["roster_overrides"]["fa"], "r")
        self.assertEqual(save["contract_overrides"]["fa"]["seasons"][0]["salary"], done[0]["salary"])
        self.assertEqual(rival["status"], "player_signed_elsewhere")

    def test_no_deal_over_a_much_stronger_offer_or_on_day_one(self):
        league, save = market()
        rival = bid(league, save, "q", 30.0)
        self.assertEqual(self.run_pass(league, save), [])
        self.assertEqual(rival["status"], "active")
        league, save = market(day=1)
        self.assertEqual(self.run_pass(league, save), [])

    def test_no_deal_when_the_sender_would_take_on_bad_salary(self):
        league, save = market(filler=18e6, filler_minutes=4.0)
        self.assertEqual(self.run_pass(league, save), [])

    def test_your_screen_shows_each_teams_offer_and_proposing_gets_the_answer(self):
        league, save = market(day=1, ask=15.0)
        active = with_transaction_context(league)
        row = next(r for r in snt.user_options(active, save, player(active, "fa"), "s")["receivers"]
                   if r["team_id"] == "r")
        self.assertTrue(row["ok"], row["problems"])          # the team's offer, whatever he will say
        self.assertNotEqual(row["read"]["band"], "yes")
        terms = snt.quote(active, save, player(active, "fa"), "s", "r", row["salary_millions"] * 1e6, row["years"],
                          outgoing_ids=row["outgoing_ids"], pick_ids=row["pick_ids"])
        _, answer = snt.settle(active, save, player(active, "fa"), terms, "s", "2027-07-03")
        self.assertEqual((answer["ok"], answer["who"]), (False, "player"))
        save["free_agency_state"]["day"] = 3
        went, answer = snt.settle(active, save, player(active, "fa"), terms, "s", "2027-07-03")
        self.assertTrue(answer["ok"], answer)
        # He signs at the lowest salary that wins him, never above what was shown, for the same players and pick.
        self.assertLess(went["salary"], terms["salary"])
        self.assertEqual((went["outgoing_ids"], went["pick_ids"]), (terms["outgoing_ids"], terms["pick_ids"]))


class TwoTriesADay(unittest.TestCase):
    """His second no to the same team on one date ends it until tomorrow. Nothing else costs anything."""

    def world(self, **kw):
        league, save = market(**kw)
        save.setdefault("state", {})["current_date"] = "2027-07-03"
        return league, save

    def propose(self, league, save, salary=20.0, *, picks=("r_2nd",), receiver="r"):
        active, terms = deal(league, save, salary, receiver=receiver, picks=picks)
        fa = player(active, "fa")
        return snt.propose(active, save, fa, terms, "r", "2027-07-03")[1]

    def count(self, save, receiver="r"):
        return snt.tries(save, "fa", receiver, "He")["used"]

    def test_two_noes_close_it_until_tomorrow_and_after_a_reload(self):
        league, save = self.world(ask=15.0)
        bid(league, save, "q", 25.0)
        self.assertEqual(self.propose(league, save, 15.0)["who"], "player")
        first = snt.tries(save, "fa", "r", "He")
        self.assertEqual((first["used"], first["closed"]), (1, False))
        self.assertIn("one more", first["note"])
        self.assertEqual(self.propose(league, save, 16.0)["who"], "player")
        save = json.loads(json.dumps(save))                      # saved and loaded again
        save["free_agent_offers"] = []                           # even terms he would now take are not looked at
        closed = self.propose(league, save, 20.0)
        self.assertEqual(closed["who"], "closed")
        self.assertIn("until tomorrow", closed["reason"])
        self.assertEqual(self.count(save), 2)
        self.assertEqual(self.count(save, "q"), 0)               # another destination is its own matter
        save["state"]["current_date"] = "2027-07-04"
        self.assertEqual(self.count(save), 0)
        self.assertTrue(self.propose(league, save, 20.0)["ok"])

    def test_a_teams_no_is_free_and_says_nothing_about_him(self):
        league, save = self.world(receiver_payroll=130e6, ask=15.0)
        answers, would = [], []
        for salary in (13.5, 18.0):                              # one he would turn down, one he would take
            active, terms = deal(league, save, salary, outgoing=(), picks=())
            would.append(snt.player_answer(active, save, terms)["ok"])
            answers.append(snt.propose(active, save, player(active, "fa"), terms, "r", "2027-07-03")[1])
        self.assertEqual(would, [False, True])
        self.assertEqual(answers[0], answers[1])
        self.assertEqual(answers[0]["who"], "sender")
        self.assertEqual(self.count(save), 0)

    def test_the_last_market_day_says_he_may_be_gone(self):
        league, save = self.world(day=5, ask=15.0)
        save["state"]["phase"] = "free_agency"
        bid(league, save, "q", 25.0)
        self.propose(league, save, 15.0)
        self.assertIn("last day of free agency", snt.tries(save, "fa", "r", "He")["note"])


class CheckingIsAGuess(unittest.TestCase):
    """Rules and money are exact before you propose; who would agree is only the assistant GM's word."""

    def read(self, league, save, salary, offset, user="r"):
        active, terms = deal(league, save, salary)
        with patch.object(trade_offers, "read_offset", return_value=offset):
            return snt.private_read(active, save, terms, user)

    def test_the_read_is_not_the_answer(self):
        league, save = market()
        active, terms = deal(league, save, 20.5)
        self.assertTrue(snt.ai_answer(active, save, terms, "r")["ok"])
        gloomy, hopeful = self.read(league, save, 20.5, -1.0), self.read(league, save, 20.5, 1.0)
        self.assertEqual(set(gloomy), {"band", "word", "line"})
        self.assertNotEqual(gloomy["band"], hopeful["band"])     # the same deal, so the word cannot be the decision
        self.assertEqual(snt.private_read(active, save, terms, "r"), snt.private_read(active, save, terms, "r"))

    def test_a_rivals_terms_cannot_be_read_off_it(self):
        league, save = market(ask=15.0)
        bid(league, save, "q", 25.0)
        lines = {self.read(league, save, salary, 0.0)["line"] for salary in (13.5, 15.0, 17.0, 18.0)}
        self.assertEqual(len(lines), 1)                          # the words don't move with your terms
        self.assertIn("likes Q's offer better", next(iter(lines)))
        self.assertNotRegex(next(iter(lines)), r"\$|\d")

    def test_the_check_action_answers_with_the_read_and_the_proposal_with_the_decision(self):
        league, save = market()
        written: list = []
        payload = {"player_id": "fa", "receiver": "r", "salary_millions": 20.0, "years": 3,
                   "outgoing_ids": ["r_13"], "pick_ids": ["r_2nd"]}
        with patch.multiple(app_actions, load_save=lambda path: save, canonical_with_save=lambda c, s: league,
                            ensure_league_save_defaults=lambda s, c: s, _edge_team_id=lambda *a: "r",
                            write_save=lambda *a: written.append(1), roster_cutdown_payload=lambda *a: {},
                            user_team_abbrev=lambda *a: "R"), \
                patch.object(play, "free_agency_ai_day_processed", return_value=True):
            run = lambda action: app_actions.roster_edge_action(action, None, league, None, dict(payload))
            checked = run("sign_and_trade_quote")
            self.assertEqual(checked["status"], "quote")
            self.assertNotIn("answer", checked)
            self.assertIn(checked["read"]["band"], trade_offers.BAND_ORDER)
            self.assertEqual(len(checked["terms"]["assets"]), 2)
            bid(league, save, "q", 30.0)
            self.assertEqual(run("sign_and_trade_quote")["tries"]["used"], 0)
            payload["salary_millions"] = 60.0                      # illegal: costs nothing
            self.assertEqual(run("sign_and_trade_submit")["answer"]["who"], "rules")
            payload["salary_millions"] = 20.0
            self.assertEqual(written, [])
            refused = run("sign_and_trade_submit")
            self.assertEqual(refused["status"], "declined")
            self.assertNotRegex(refused["answer"]["reason"], r"\$|\d")
            self.assertEqual((refused["tries"]["used"], len(written)), (1, 1))
            save["free_agent_offers"] = []
            self.assertEqual(run("sign_and_trade_submit")["status"], "executed")


if __name__ == "__main__":
    unittest.main()
