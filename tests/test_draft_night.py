"""Draft night: what leaves the server, and the offers for the user's pick (pass 10)."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from nba_gm_data.app_actions import dispatch_app_action, load_app_canonical
from nba_gm_data.draft import preferred_prospect_for_pick
from nba_gm_data.offseason_calendar import draft_dates
from nba_gm_data.save import (canonical_with_save, create_league_save, ensure_league_save_defaults, load_save,
                              run_draft_lottery, write_save)
from nba_gm_data.transactions import with_transaction_context

ROOT = Path(__file__).resolve().parents[1]
YEAR = "2027"
TEAM = "GSW"
# A prospect's own record and the engine's working: none of it may be in an answer outside the public board.
HIDDEN = {"potential", "current_ability", "ceiling", "floor", "confidence", "volatility", "development_curve",
          "scouting_prior", "latent_tail", "medical_profile", "input_parts", "public_stats", "decision",
          "team_board_rank", "bpa_rank", "grade_gap_to_bpa", "incoming_rookie", "transaction_log"}


class DraftFixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canonical = load_app_canonical(ROOT)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "save.json"
            create_league_save(ROOT, cls.canonical, TEAM, path, seed=23)
            run_draft_lottery(cls.canonical, path, year=YEAR, seed=4)
            save = load_save(path)
            save["state"] = {"current_date": draft_dates(2027)[0].isoformat(), "phase": "draft", "legal_actions": ["advance"]}
            write_save(path, save)
            dispatch_app_action("draft_room", {"save_path": path, "team": TEAM, "year": YEAR, "seed": 7},
                                root=ROOT, save_dir=path.parent, canonical=cls.canonical)
            cls.opened = load_save(path)

    def setUp(self):
        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "save.json"
        write_save(self.path, deepcopy(self.opened))

    def call(self, action, **payload):
        return dispatch_app_action(action, {"save_path": self.path, "team": TEAM, "year": YEAR, "seed": 7, **payload},
                                   root=ROOT, save_dir=self.path.parent, canonical=self.canonical)


class HiddenRatingsTests(DraftFixture):
    def assert_clean(self, answer):
        state = load_save(self.path)["draft_state"]
        unmade = state["draft"]["pending_draft_selections"][state["current_index"]:]
        names = {item["prospect"]["name"] for item in unmade}
        ids = {item["prospect"]["id"] for item in unmade}
        slugs = {str(pid).removeprefix("draft_prospect_").replace("_", "-") for pid in ids}
        found = []

        def walk(value, where):
            if where.endswith(".draft_board"):
                return  # every prospect with his public numbers: the board itself
            if isinstance(value, dict):
                for key, item in value.items():
                    if key in HIDDEN:
                        found.append(f"{where}.{key}")
                    walk(item, f"{where}.{key}")
            elif isinstance(value, list):
                for item in value:
                    walk(item, f"{where}[]")
            elif isinstance(value, str) and (value in names or value in ids or any(slug in value for slug in slugs)):
                found.append(f"{where} = {value}")

        walk(answer, "answer")
        self.assertEqual(sorted(set(found))[:8], [])

    def test_the_room_and_every_sim_reply_carry_no_hidden_rating_and_no_planned_pick(self):
        self.assert_clean(self.call("draft_room"))
        for _ in range(3):
            self.assert_clean(self.call("draft_sim_current", slim_room=True))
        self.assert_clean(self.call("draft_sim_current"))
        self.assert_clean(self.call("draft_sim_to_user"))
        mine = self.call("draft_room")
        self.assertTrue(mine["current_pick_is_user_owned"])
        taken = {row["prospect"]["id"] for row in mine["previous_picks"]}
        choice = next(e["prospect"]["id"] for e in mine["draft_board"]["entries"] if e["prospect"]["id"] not in taken)
        self.assert_clean(self.call("draft_apply_current", prospect_id=choice))

    def test_finished_picks_still_say_who_was_taken(self):
        room = self.call("draft_sim_current")["room"]
        first = room["previous_picks"][0]["prospect"]
        for key in ("id", "name", "position", "age", "height_inches", "draft_year"):
            self.assertTrue(first.get(key), key)


class OfferTests(DraftFixture):
    def on_the_clock_with_offers(self):
        """Run the draft to the user's first pick that draws offers."""
        for _ in range(4):
            self.call("draft_sim_to_user")
            answer = self.call("draft_offers")
            if answer["offers"]:
                return self.call("draft_room"), answer["offers"]
            room = self.call("draft_room")
            taken = {row["prospect"]["id"] for row in room["previous_picks"]}
            self.call("draft_apply_current", prospect_id=next(
                e["prospect"]["id"] for e in room["draft_board"]["entries"] if e["prospect"]["id"] not in taken))
        self.fail("no pick of the user's drew an offer")

    def order(self):
        pending = load_save(self.path)["draft_state"]["draft"]["pending_draft_selections"]
        return [(item["selection"]["team_id"], item["selection"]["prospect_id"]) for item in pending]

    def board_choice(self, index):
        """What the owner of the pick at ``index`` takes from its own board out of who is left."""
        save = ensure_league_save_defaults(load_save(self.path), self.canonical)
        active = with_transaction_context(canonical_with_save(self.canonical, save))
        state = save["draft_state"]
        pending = state["draft"]["pending_draft_selections"]
        item = pending[index]
        want = preferred_prospect_for_pick(active, YEAR, item["selection"]["team_id"], item["selection"]["overall_pick"],
                                           [deepcopy(row["prospect"]) for row in pending[index:]], int(state["draft"]["seed"]))
        return want["id"]

    def assert_board_choice(self, index):
        pending = load_save(self.path)["draft_state"]["draft"]["pending_draft_selections"]
        self.assertEqual(pending[index]["prospect"]["id"], self.board_choice(index))

    def test_asking_for_offers_changes_nothing_and_repeats(self):
        self.on_the_clock_with_offers()
        before = self.path.read_bytes()
        first = self.call("draft_offers")
        self.assertEqual(first, self.call("draft_offers"))
        self.assertEqual(self.path.read_bytes(), before)
        for offer in first["offers"]:
            self.assertTrue(offer["gets"] or offer["moves_to"])
        self.assertLessEqual(len(first["offers"]), 3)

    def test_ignoring_offers_leaves_the_draft_as_it_was(self):
        def run(ask):
            self.path = Path(self.directory.name) / f"{int(ask)}.json"
            write_save(self.path, deepcopy(self.opened))
            picks = []
            for _ in range(3):
                self.call("draft_sim_to_user")
                if ask:
                    self.call("draft_offers")
                room = self.call("draft_room")
                if not room.get("current_pick_is_user_owned"):
                    break
                taken = {row["prospect"]["id"] for row in room["previous_picks"]}
                self.call("draft_apply_current", prospect_id=next(
                    e["prospect"]["id"] for e in room["draft_board"]["entries"] if e["prospect"]["id"] not in taken))
            self.call("draft_sim_to_user")
            return self.order()
        self.assertEqual(run(False), run(True))

    def test_accepting_moves_the_pick_and_the_buyer_uses_its_own_board(self):
        room, offers = self.on_the_clock_with_offers()
        index = room["state"]["current_index"]
        pick_id = room["current_selection"]["selection"]["pick_id"]
        allowance = deepcopy(load_save(self.path)["draft_state"].get("ai_draft_trade_budget"))
        offer = offers[0]
        answer = self.call("draft_accept_offer", offer_id=offer["id"])
        self.assertEqual(answer["status"], "accepted")
        current = answer["room"]["current_selection"]["selection"]
        self.assertEqual((current["pick_id"], current["team_id"]), (pick_id, offer["team"]["id"]))
        self.assertFalse(answer["room"]["current_pick_is_user_owned"])
        self.assertEqual(load_save(self.path)["draft_state"].get("ai_draft_trade_budget"), allowance)
        self.assert_board_choice(index)
        mine = {row["selection"]["pick_id"] for row in answer["room"]["upcoming_order"]
                if row["selection"]["team_id"] == "team_gsw"}
        self.assertTrue(set(offer["get"]) & mine or offer["moves_to"] is None)
        after = self.call("draft_sim_current")
        self.assertEqual(after["status"], "applied")
        self.assertEqual(after["room"]["state"]["current_index"], index + 1)
        self.assertEqual(self.call("draft_accept_offer", offer_id=offer["id"])["status"], "blocked")

    def test_an_offer_opened_in_the_trade_screen_gets_the_same_yes(self):
        _, offers = self.on_the_clock_with_offers()
        offer = offers[0]
        picks = lambda ids: [{"kind": "pick", "value": value} for value in ids]
        deal = {"from_team": TEAM, "to_team": offer["team"]["abbrev"], "from_assets": picks(offer["give"]),
                "to_assets": picks(offer["get"])}
        read = self.call("evaluate_trade", **deal)
        self.assertEqual(read["private_read"]["band"], "yes")
        made = self.call("make_trade_offer", **deal)
        self.assertEqual(self.call("trade_talk", proposal_id=made["proposal_id"], move="accept")["status"], "applied",
                         made.get("talk"))
        self.assertEqual(self.call("draft_room")["current_selection"]["selection"]["team_id"], offer["team"]["id"])

    def test_trading_up_in_the_trade_screen_hands_the_user_the_pick_on_the_clock(self):
        room = self.call("draft_room")
        current = room["current_selection"]["selection"]
        partner = room["current_selection"]["team"]["abbrev"]
        picks = [a for a in self.call("team_assets", team=TEAM)["assets"] if a["kind"] == "pick" and not a["has_conditions"]]
        firsts = [a for a in picks if a["round"] == 1]
        seconds = [a for a in picks if a["round"] == 2]
        for give in (firsts[:2] + seconds[:2], firsts[:1] + seconds, firsts[::2] + seconds):
            offered = self.call("make_trade_offer", from_team=TEAM, to_team=partner,
                                from_assets=[{"kind": "pick", "value": a["id"]} for a in give],
                                to_assets=[{"kind": "pick", "value": current["pick_id"]}])
            if offered["status"] != "illegal":
                break
        self.assertEqual(self.call("trade_talk", proposal_id=offered["proposal_id"], move="accept")["status"], "applied",
                         offered.get("status"))
        room = self.call("draft_room")
        self.assertEqual(room["current_selection"]["selection"]["team_id"], "team_gsw")
        self.assertTrue(room["current_pick_is_user_owned"])
        taken = room["draft_board"]["entries"][4]["prospect"]["id"]
        self.assertEqual(self.call("draft_apply_current", prospect_id=taken)["status"], "applied")
        picked = self.call("draft_room")["previous_picks"][0]
        self.assertEqual((picked["selection"]["team_id"], picked["prospect"]["id"]), ("team_gsw", taken))
        want = self.board_choice(1)   # the picks after it react: the next team chooses from who is left
        self.assertEqual(self.call("draft_sim_current")["room"]["previous_picks"][1]["prospect"]["id"], want)


if __name__ == "__main__":
    unittest.main()


class CallButtonTests(DraftFixture):
    """PASS19: Trade up and Trade down."""

    def test_down_works_before_your_turn_and_up_names_a_price(self):
        room = self.call("draft_room")
        self.assertFalse(room["current_pick_is_user_owned"])
        before = self.path.read_text()
        down = self.call("draft_offers", direction="down", later=True)["offers"]
        up = self.call("draft_offers", direction="up")["offers"]
        self.assertEqual(before, self.path.read_text(), "looking changes nothing")
        self.assertTrue(down and up)
        mine = room["remaining_user_picks"][0]
        for offer in up:
            self.assertLess(offer["moves_to"], mine)
            self.assertTrue(offer["gives"] and offer["gets"])
        # A later pick is priced at its real slot: nobody gives up a top-five pick for a late first and a second.
        self.assertFalse(self.call("draft_offers", direction="up", target=5)["offers"])

    def test_taking_a_move_up_gives_you_the_pick(self):
        offer = self.call("draft_offers", direction="up")["offers"][0]
        answer = self.call("draft_accept_offer", direction="up", offer_id=offer["id"])
        self.assertEqual("accepted", answer["status"], answer.get("notes"))
        self.assertIn(offer["moves_to"], answer["room"]["remaining_user_picks"])

    def test_the_war_room_names_the_lead_and_thin_spots_and_no_prospect(self):
        room = self.call("draft_room")
        self.assertTrue(room["war_room"]["lead"]["name"])
        self.assertTrue(set(room["war_room"]["needs"].values()) <= {"guard", "wing", "big"})
        state = load_save(self.path)["draft_state"]
        text = str(room["war_room"])
        for item in state["draft"]["pending_draft_selections"]:
            self.assertNotIn(item["prospect"]["name"], text)
