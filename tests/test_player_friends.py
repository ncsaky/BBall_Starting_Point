"""PLAYER-FRIENDS: friendships from seasons together, and what they change (docs/agents/tasks/player-friends.md)."""
from __future__ import annotations

import unittest
from unittest import mock

from nba_gm_data import player_friends as pf


def _player(pid: str, team: str | None) -> dict:
    return {"id": pid, "name": f"Test {pid}", "team_id": team, "espn_player_id": f"none-{pid}"}


def _league(players: list[dict]) -> dict:
    teams = sorted({p["team_id"] for p in players if p.get("team_id")} | {"team_aaa", "team_bbb", "team_ccc"})
    return {"players": players, "teams": [{"id": t, "abbrev": t[5:].upper(), "city": t[5:].title()} for t in teams]}


def _ledger(rows: dict[str, dict[str, tuple[str, float]]], champions: dict[str, str] | None = None) -> dict:
    """{season: {player: (team abbrev, minutes)}}"""
    return {season: {"teams": {pid: team for pid, (team, _m) in players.items()},
                     "minutes": {pid: m for pid, (_t, m) in players.items()},
                     "champion": (champions or {}).get(season), "stars": []}
            for season, players in rows.items()}


def _save(season: str, ledger: dict, **extra) -> dict:
    return {"meta": {"season": season, "user_team_id": "team_usr"}, "franchise_ledger": ledger, **extra}


ORDINARY = {"voice": "ordinary", "ego": "ordinary"}


class BondTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = mock.patch("nba_gm_data.player_people.personality", return_value=dict(ORDINARY))
        patcher.start()
        self.addCleanup(patcher.stop)

    def build(self, players, ledger_rows, champions=None, season="2030-31"):
        save = _save(season, _ledger(ledger_rows, champions))
        return pf.build(_league(players), save, season), save

    def test_four_full_seasons_as_starters_make_close_friends(self):
        rows = {f"{y}-{str(y + 1)[2:]}": {"a": ("AAA", 2400.0), "b": ("AAA", 2000.0)} for y in range(2026, 2030)}
        book, _ = self.build([_player("a", "team_aaa"), _player("b", "team_aaa")], rows)
        friend = book["players"]["a"][0]
        self.assertEqual(friend["id"], "b")
        # 2029 counts in full, 2028 x0.93, 2027 x0.93^2, 2026 x0.93^3: 3.53 of 4 seasons.
        self.assertAlmostEqual(friend["bond"], (1 + 0.93 + 0.93 ** 2 + 0.93 ** 3) / 4, places=3)
        self.assertTrue(pf.is_close(friend))
        self.assertEqual(pf.history_words(friend), "AAA 2026-30")

    def test_a_star_and_a_twelfth_man_are_not_friends(self):
        rows = {f"{y}-{str(y + 1)[2:]}": {"a": ("AAA", 2400.0), "b": ("AAA", 300.0)} for y in range(2026, 2030)}
        book, _ = self.build([_player("a", "team_aaa"), _player("b", "team_aaa")], rows)
        self.assertEqual(book["players"], {})

    def test_a_title_together_adds_and_is_named(self):
        rows = {"2028-29": {"a": ("AAA", 2000.0), "b": ("AAA", 2000.0)}, "2029-30": {"a": ("AAA", 2000.0), "b": ("AAA", 2000.0)}}
        book, _ = self.build([_player("a", "team_aaa"), _player("b", "team_aaa")], rows, {"2029-30": "AAA"})
        friend = book["players"]["a"][0]
        self.assertAlmostEqual(friend["bond"], (1 + 0.93) / 4 + pf.RING_BOND, places=3)
        self.assertIn("won 2030 together", pf.history_words(friend))

    def test_old_bonds_fade_to_a_floor(self):
        rows = {f"{y}-{str(y + 1)[2:]}": {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)} for y in range(2000, 2006)}
        book, _ = self.build([_player("a", "team_aaa"), _player("b", "team_bbb")], rows)
        self.assertAlmostEqual(book["players"]["a"][0]["bond"], 6 * pf.FADE_FLOOR / 4, places=3)

    def test_friendship_is_mutual_and_capped(self):
        others = [f"o{i}" for i in range(pf.MAX_FRIENDS + 2)]
        rows = {f"{y}-{str(y + 1)[2:]}": {pid: ("AAA", 2000.0) for pid in ["a", *others]} for y in range(2026, 2030)}
        book, _ = self.build([_player(pid, "team_aaa") for pid in ["a", *others]], rows)
        self.assertEqual(len(book["players"]["a"]), pf.MAX_FRIENDS)
        for row in book["players"]["a"]:
            self.assertIn("a", [r["id"] for r in book["players"][row["id"]]])

    def test_a_difficult_player_has_fewer_friends(self):
        rows = {"2028-29": {"a": ("AAA", 2000.0), "b": ("AAA", 2000.0)}, "2029-30": {"a": ("AAA", 2000.0), "b": ("AAA", 2000.0)},
                "2027-28": {"a": ("AAA", 2000.0), "b": ("AAA", 900.0)}}   # bond 0.59, x0.75 for a difficult player
        players = [_player("a", "team_aaa"), _player("b", "team_aaa")]
        book, _ = self.build(players, rows)
        self.assertTrue(book["players"])
        with mock.patch("nba_gm_data.player_people.personality",
                        side_effect=lambda pid: {"voice": "ordinary", "ego": "difficult" if pid == "a" else "ordinary"}):
            book, _ = self.build(players, rows)
        self.assertEqual(book["players"], {})

    def test_a_recorded_season_counts_in_the_offseason(self):
        rows = {"2029-30": {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)}, "2030-31": {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)}}
        book, _ = self.build([_player("a", "team_aaa"), _player("b", "team_aaa")], rows, season="2030-31")
        self.assertAlmostEqual(book["players"]["a"][0]["bond"] if book["players"] else 0.0, 0.0)   # 1.93 / 4: not yet
        rows["2028-29"] = {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)}
        book, _ = self.build([_player("a", "team_aaa"), _player("b", "team_aaa")], rows, season="2030-31")
        self.assertAlmostEqual(book["players"]["a"][0]["bond"], (1 + 0.93 + 0.93 ** 2) / 4, places=3)

    def test_retired_players_are_left_out(self):
        rows = {f"{y}-{str(y + 1)[2:]}": {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)} for y in range(2026, 2031)}
        save = _save("2030-31", _ledger(rows), retired_player_ids=["b"])
        book = pf.build(_league([_player("a", "team_aaa"), _player("b", None)]), save, "2030-31")
        self.assertEqual(book["players"], {})

    def test_ensure_rebuilds_when_a_season_is_recorded(self):
        rows = {f"{y}-{str(y + 1)[2:]}": {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)} for y in range(2027, 2030)}
        save = _save("2030-31", _ledger(rows))
        league = _league([_player("a", "team_aaa"), _player("b", "team_aaa")])
        first = pf.ensure(league, save)["players"]["a"][0]["bond"]
        self.assertIs(pf.ensure(league, save), save[pf.STORE_KEY])
        save["franchise_ledger"].update(_ledger({"2030-31": {"a": ("AAA", 2400.0), "b": ("AAA", 2400.0)}}))
        save["meta"]["season"] = "2031-32"
        self.assertGreater(pf.ensure(league, save)["players"]["a"][0]["bond"], first * 0.9)
        self.assertEqual(save[pf.STORE_KEY]["ledger_seasons"], 4)


def _with_friends(save: dict, pairs: list[tuple[str, str, float]]) -> dict:
    book = {"version": pf.VERSION, "season": save["meta"]["season"], "players": {},
            "ledger_seasons": len(save.get("franchise_ledger") or {})}
    for a, b, bond in pairs:
        for me, other in ((a, b), (b, a)):
            book["players"].setdefault(me, []).append({"id": other, "bond": bond, "team": "AAA", "first": 2026,
                                                       "last": 2029, "ring": None})
    save[pf.STORE_KEY] = book
    return save


class EffectTests(unittest.TestCase):
    def test_free_agent_points_scale_with_bond_and_standing(self):
        save = _with_friends(_save("2030-31", {}), [("fa", "star", 0.9), ("fa", "bench", 0.9)])
        save["player_people"] = {"expected_minutes": {"star": 34.0, "bench": 6.0}}
        points, ids = pf.fa_points(save, "fa", {"star", "someone"})
        self.assertAlmostEqual(points, 0.9 * pf.FA_POINTS_PER_BOND * 1.0)
        self.assertEqual(ids, ["star"])
        points, _ = pf.fa_points(save, "fa", {"bench"})
        self.assertAlmostEqual(points, round(0.9 * pf.FA_POINTS_PER_BOND * pf.STANDING_WEIGHT["bench"], 2))
        save = _with_friends(_save("2030-31", {}), [("fa", "s1", 0.8), ("fa", "s2", 0.6)])
        save["player_people"] = {"expected_minutes": {"s1": 34.0, "s2": 34.0}}
        self.assertEqual(pf.fa_points(save, "fa", {"s1", "s2"}), (8.0 + 0.5 * 6.0, ["s1", "s2"]))   # the second at half
        save = _with_friends(_save("2030-31", {}), [("fa", f"s{i}", 1.0) for i in range(4)])
        save["player_people"] = {"expected_minutes": {f"s{i}": 34.0 for i in range(4)}}
        self.assertEqual(pf.fa_points(save, "fa", {f"s{i}" for i in range(4)})[0], pf.FA_POINTS_CAP)

    def test_a_request_names_friends_teams_then_contenders(self):
        players = [_player("p", "team_aaa"), _player("f1", "team_bbb"), _player("f2", "team_ccc"), _player("f3", "team_aaa")]
        league = _league(players)
        save = _with_friends(_save("2030-31", {}), [("p", "f1", 0.6), ("p", "f2", 0.95), ("p", "f3", 1.0)])
        save["player_people"] = {"expected_minutes": {"f1": 34.0, "f2": 34.0, "f3": 34.0}}
        wish = pf.wish_list(league, save, "p", "team_aaa", star=True, concern="role")
        self.assertEqual([w["team_id"] for w in wish], ["team_ccc", "team_bbb"])   # not his own team's friend
        self.assertEqual(pf.wish_sentence(league, wish), "He would like to join Test f2 in Ccc or Test f1 in Bbb.")
        lonely = _with_friends(_save("2030-31", {}), [])
        lonely["team_records"] = {"team_bbb": {"wins": 60, "losses": 22}, "team_ccc": {"wins": 52, "losses": 30}}
        wish = pf.wish_list(league, lonely, "p", "team_aaa", star=True, concern="direction")
        self.assertEqual([w["team_id"] for w in wish], ["team_bbb", "team_ccc"])
        self.assertEqual(pf.wish_sentence(league, wish), "He would like a contender: Bbb or Ccc.")
        self.assertEqual(pf.wish_list(league, lonely, "p", "team_aaa", star=True, concern="role"), [])

    def test_buyers_off_his_list_pay_less(self):
        save = {"player_people": {"ladder": {"p": {"stage": "wants_out", "public": True, "wish": [{"team_id": "team_bbb"}]},
                                             "q": {"stage": "wants_out", "public": False, "wish": [{"team_id": "team_bbb"}]}}}}
        league = {"people_wish": pf.wish_marks(save)}
        self.assertEqual(league["people_wish"], {"p": ["team_bbb"]})
        self.assertEqual(pf.off_list_discount(league, "p", "team_bbb"), 0.0)
        self.assertEqual(pf.off_list_discount(league, "p", "team_ccc"), pf.OFF_LIST_DISCOUNT)
        self.assertEqual(pf.off_list_discount(league, "q", "team_ccc"), 0.0)   # a private request names nobody yet

    def test_trading_a_friend_and_joining_one(self):
        save = _with_friends(_save("2030-31", {}), [("stay", "gone", 1.0), ("gone", "there", 0.5)])
        save["player_people"] = {"ladder": {"gone": {"stage": "wants_out", "wish": [{"team_id": "team_bbb"}]}}}
        rosters = {"team_aaa": [_player("stay", "team_aaa"), _player("gone", "team_aaa")],
                   "team_bbb": [_player("there", "team_bbb")]}
        out = pf.trade_friend_effects(save, {"gone": "team_bbb"}, {"gone": "team_aaa"}, rosters)
        self.assertAlmostEqual(out["stay"]["confidence"], pf.FRIEND_GONE_CONFIDENCE)
        self.assertAlmostEqual(out["there"]["confidence"], pf.FRIEND_CAME_CONFIDENCE * 0.5)
        self.assertAlmostEqual(out["gone"]["confidence"], pf.FRIEND_CAME_CONFIDENCE * 0.5 + pf.WISH_GRANTED_CONFIDENCE)
        self.assertIn("traded where he asked to go", out["gone"]["reasons"])
        out = pf.trade_friend_effects(save, {"gone": "team_ccc"}, {"gone": "team_aaa"}, {**rosters, "team_ccc": []})
        self.assertAlmostEqual(out["gone"]["confidence"], pf.WISH_DENIED_CONFIDENCE)


class FreeAgencyRefreshTests(unittest.TestCase):
    def test_a_friend_signing_raises_the_other_offer(self):
        from nba_gm_data import play
        save = _with_friends(_save("2030-31", {}), [("fa", "pal", 1.0)])
        save["player_people"] = {"expected_minutes": {"pal": 34.0}}
        offer = {"player_id": "fa", "team_id": "team_bbb", "aav_millions": 20.0, "ask_millions": 25.0, "years": 3,
                 "terms_factor": 1.0, "interest_score": 0.0,
                 "interest_context": {"context_score": 60.0, "context_raw": 60.0, "friends": 0.0, "friend_ids": []}}
        league = {"players": [{"id": "fa", "team_id": None, "age": 27}, {"id": "pal", "team_id": "team_ccc"}]}
        self.assertFalse(play.refresh_friend_pull(league, save, offer))
        league["players"][1]["team_id"] = "team_bbb"
        with mock.patch.object(play, "free_agency_preferred_years", return_value=3):
            self.assertTrue(play.refresh_friend_pull(league, save, offer))
            expected = play.offer_interest_score(20.0, 25.0, 3, 3, 70.0)
        self.assertEqual(offer["interest_context"]["context_score"], 70.0)
        self.assertEqual(offer["interest_context"]["friend_ids"], ["pal"])
        self.assertEqual(offer["interest_score"], expected)


if __name__ == "__main__":
    unittest.main()
