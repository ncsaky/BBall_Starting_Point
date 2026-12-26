"""SPEED-1224: answers kept until the save changes, the league shared by page requests and the shared trait lookup.

A stale number on screen would be worse than a slow one: after every kind of change (a trade, a signing, new minutes, a
day simulated, an undo, another save, another team) each kept answer must equal one worked out from nothing, and asking
for a page must leave the shared league and save exactly as they were.
"""
from __future__ import annotations

import json
import pickle
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as aa, draft, play, playoff_level, save as engine, save_recovery, transactions as tx
from nba_gm_data.save_recovery import restore_export

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests/fixtures/trade_year_seed17.nbagm.zip"   # a league on 2027-02-03, before the deadline


def plain(value):
    return json.loads(json.dumps(value, sort_keys=True, default=str))


def fingerprint(context):
    """The shared save and league, without the league's own caches."""
    return {name: {key: pickle.dumps(value) for key, value in context[name].items() if not str(key).startswith("_")}
            for name in ("save", "active")}


class KeptAnswerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = Path(tempfile.mkdtemp())
        cls.addClassCleanup(shutil.rmtree, cls.folder, True)
        quiet = patch.object(save_recovery, "_checkpoint_due", return_value=False)   # no background zip of the test saves
        quiet.start()
        cls.addClassCleanup(quiet.stop)
        cls.canonical = aa.load_app_canonical(ROOT)

    def career(self, name):
        path = self.folder / f"{name}.json"
        restore_export(path, FIXTURE.read_bytes())
        return path

    def act(self, path, action, **payload):
        return aa.dispatch_app_action(action, {"save_path": str(path), **payload}, root=ROOT, save_dir=self.folder,
                                      canonical=self.canonical)

    def teams_and_players(self, path):
        save = engine.load_save(path)
        active = engine.canonical_with_save(self.canonical, save)
        mine = save["meta"]["user_team_id"]
        rows = {}
        for player in active["players"]:
            if player.get("team_id") and not player.get("_inactive_player"):
                rows.setdefault(player["team_id"], []).append(player)
        for team in rows.values():
            team.sort(key=lambda p: (-float(p.get("minutes_projection") or 0), p["id"]))
        return save, active, mine, rows

    def reads(self, path):
        """Every kept page, and the requests that now share the league."""
        save, _active, mine, rows = self.teams_and_players(path)
        other = next(team for team in sorted(rows) if team != mine)
        me, him = rows[mine][2]["id"], rows[other][3]["id"]
        abbrev = engine.team_id_to_abbrev
        spec = lambda pid: [{"kind": "player", "id": pid}]
        moves = {"teams": [abbrev(mine), abbrev(other)], "moves": [{"to_team": abbrev(other), "player_ids": [me]},
                                                                  {"to_team": abbrev(mine), "player_ids": [him]}]}
        return {
            "player_finder": {}, "roster_cutdown": {}, "league_leaders": {"stat": "points", "limit": 40},
            "league_traits": {"trait": "overall", "limit": 80}, "extension_room": {},
            "team_fit": {"player_id": me}, "move_fit": {"without": [me], "adding": [him]},
            "roster_fit": {"player_id": me}, "trade_team_impact": moves, "trade_forecast": moves,
            "evaluate_trade": {"from_team": abbrev(mine), "to_team": abbrev(other), "from_assets": spec(me),
                               "to_assets": spec(him), "pick_rules": [], "seed": 7},
        }

    def answers(self, path, reads, *, fresh=False):
        """``fresh``: from nothing, and in the opposite order, so no page can lean on what another left behind."""
        if fresh:
            aa.invalidate_read_cache(path)
        return {action: plain(self.act(path, action, **reads[action])) for action in (reversed(reads) if fresh else reads)}

    def check(self, path, before, reads, change, *, differs=()):
        kept = self.answers(path, reads)
        fresh = self.answers(path, reads, fresh=True)
        for action in reads:
            with self.subTest(change=change, action=action):
                self.assertEqual(kept[action], fresh[action], "a kept answer outlived the change")
        moved = {action for action in reads if kept[action] != before[action]}
        with self.subTest(change=change):
            self.assertTrue(moved, "the change should show somewhere")
            self.assertEqual(set(differs) - moved, set(), "the change should show here")
        return kept

    def test_every_kept_answer_is_dropped_when_the_save_changes(self):
        path = self.career("changes")
        reads = self.reads(path)
        now = self.answers(path, reads)
        self.assertEqual(self.answers(path, reads), now, "asking twice gives the same answer")
        _save, active, mine, rows = self.teams_and_players(path)

        # New minutes, through the depth chart's own action.
        self.assertNotEqual(self.act(path, "set_minutes_plan", mode="rule", youth=80, pins={rows[mine][-1]["id"]: 30}).get("status"), "blocked")
        now = planned = self.check(path, now, reads, "minutes")

        # A trade, taken back (the save before it is restored), then made again.
        other = next(team for team in sorted(rows) if team != mine)

        def trade():
            save = engine.load_save(path)
            save["roster_overrides"].update({rows[mine][4]["id"]: other, rows[other][4]["id"]: mine})
            engine.write_save(path, save)
        trade()
        now = self.check(path, now, reads, "trade", differs=("player_finder", "roster_cutdown", "trade_team_impact"))
        self.act(path, "recover_save")
        now = self.check(path, now, reads, "undo", differs=("player_finder", "roster_cutdown", "trade_team_impact"))
        self.assertTrue(now == planned, "the undo brings back the answers from before the trade")
        trade()
        now = self.answers(path, reads)
        save = engine.load_save(path)
        signed = next(p for p in active["players"] if not p.get("team_id") and not p.get("_inactive_player"))["id"]
        save["roster_overrides"][signed] = mine
        save["roster_overrides"][rows[mine][-2]["id"]] = None   # his place: 15 players, so the day can be played
        save["contract_overrides"][signed] = {"player_id": signed, "team_id": mine, "aav_millions": 2.0, "years": 1,
                                              "season": save["meta"]["season"], "signed_season": save["meta"]["season"]}
        save["free_agent_player_ids"] = [i for i in save.get("free_agent_player_ids") or [] if i != signed]
        engine.write_save(path, save)
        now = self.check(path, now, reads, "signing", differs=("player_finder", "roster_cutdown"))

        day = engine.load_save(path)["state"]["current_date"]
        self.act(path, "advance_save", days=1, seed=7)
        self.assertGreater(engine.load_save(path)["state"]["current_date"], day)
        self.check(path, now, reads, "day simulated", differs=("league_leaders",))

    def test_another_save_and_another_team_get_their_own_answers(self):
        one, two = self.career("one"), self.career("two")
        reads = self.reads(one)
        before = self.answers(one, reads)
        save, active, mine, rows = self.teams_and_players(two)
        other = next(team for team in sorted(rows) if team != mine)
        save["roster_overrides"].update({rows[mine][4]["id"]: other, rows[other][4]["id"]: mine})
        engine.write_save(two, save)
        self.check(two, before, reads, "another save", differs=("player_finder", "roster_cutdown"))
        self.assertEqual(self.answers(one, reads), before)
        rooms = [plain(self.act(one, "extension_room", player_id=rows[mine][n]["id"])) for n in (1, 2)]
        self.assertNotEqual(rooms[0], rooms[1])
        self.assertNotEqual(plain(self.act(one, "league_leaders", stat="assists")), before["league_leaders"])

    def test_asking_for_a_page_leaves_the_shared_league_and_save_alone(self):
        path = self.career("pure")
        reads = self.reads(path)
        aa.invalidate_read_cache(path)
        self.act(path, "dashboard_snapshot")
        context = aa.dashboard_read_context(self.canonical, path)
        aa.transaction_read_active(context)
        file_before, before = path.read_bytes(), fingerprint(context)
        trade, (_save, _active, mine, rows) = reads["evaluate_trade"], self.teams_and_players(path)
        reads["find_trade_for_assets"] = {"seller_team": trade["from_team"], "for_team": trade["to_team"], "limit": 3, "seed": 7,
                                          "assets": [{"kind": "player", "value": rows[mine][4]["name"]}]}
        for action, payload in reads.items():
            with self.subTest(action=action):
                self.act(path, action, **payload)
                after = fingerprint(context)
                self.assertIs(aa.dashboard_read_context(self.canonical, path), context, "the page wrote the save")
                for name in before:
                    changed = [key for key in before[name].keys() | after[name].keys() if before[name].get(key) != after[name].get(key)]
                    self.assertEqual(changed, [], f"{action} edited the shared {name}")
        self.assertEqual(path.read_bytes(), file_before)


class SharedLookupTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.mkdtemp()
        cls.addClassCleanup(shutil.rmtree, folder, True)
        path = Path(folder) / "shared.json"
        restore_export(path, FIXTURE.read_bytes())
        cls.save = engine.load_save(path)
        cls.league = engine.canonical_with_save(aa.load_app_canonical(ROOT), cls.save)
        cls.path = path

    def moved(self, league):
        """Two starters swap teams, in a view over the same trait rows."""
        teams = sorted({p["team_id"] for p in league["players"] if p.get("team_id")})[:2]
        stars = [max((p for p in league["players"] if p.get("team_id") == t), key=lambda p: (p.get("minutes_projection") or 0, p["id"])) for t in teams]
        to = {stars[0]["id"]: teams[1], stars[1]["id"]: teams[0]}
        view = {k: v for k, v in league.items() if k == "_ratings_model" or not str(k).startswith("_")}
        view["players"] = [{**p, "team_id": to[p["id"]]} if p["id"] in to else p for p in league["players"]]
        return view, to, teams

    def test_the_shared_trait_lookup_gives_every_rating_unchanged(self):
        view, _to, _teams = self.moved(self.league)
        shared = engine.share_trait_index(dict(view), self.league)
        self.assertEqual(engine.trait_values_by_player(shared), engine.trait_values_by_player(view))
        for player in view["players"][::25]:
            self.assertEqual(engine.player_display_attribute_summary(shared, player["id"]),
                             engine.player_display_attribute_summary(view, player["id"]))
        with self.assertRaises(ValueError):   # new trait rows (development, a signed rookie) must build their own
            engine.share_trait_index({**view, "traits": list(view["traits"])}, self.league)

    def test_a_read_only_leagues_kept_ratings_never_reach_a_what_if_league(self):
        league = {**self.league, "_read_only_league": True}
        view, to, teams = self.moved(self.league)
        ids = [p["id"] for p in league["players"] if p.get("team_id") in teams]
        self.assertEqual([engine.player_display_attribute_summary(league, i) for i in ids],
                         [engine.player_display_attribute_summary(self.league, i) for i in ids])
        engine.player_display_attribute_summary(league, ids[0])["overall"] = -1.0   # a caller's edit stays his own
        self.assertNotEqual(engine.player_display_attribute_summary(league, ids[0])["overall"], -1.0)
        carried = {**league, "players": view["players"]}   # the flag and the kept answers come along with the copy
        for team in teams:
            self.assertEqual([p["id"] for p in playoff_level._rotation(carried, team)],
                             [p["id"] for p in playoff_level._rotation(view, team)])
        for pid in to:
            self.assertEqual(engine.player_display_attribute_summary(carried, pid),
                             engine.player_display_attribute_summary(view, pid))

    def test_the_kept_team_ratings_follow_minutes_and_rosters(self):
        league = {**self.league, "_read_only_league": True}
        view, _to, teams = self.moved(self.league)
        self.assertEqual(engine.team_identity_report(league, self.save), engine._team_identity_report(self.league, self.save))
        carried = {**league, "players": view["players"]}
        self.assertEqual(engine.team_identity_report(carried, self.save), engine._team_identity_report(view, self.save))
        save = {**self.save}
        first = engine.team_identity_report(league, save)
        out = next(p["id"] for p in league["players"] if p.get("team_id") == teams[0])
        save["health_states"] = [*(save.get("health_states") or []), {"player_id": out, "availability_status": "out", "return_date": "2028-01-01"}]
        self.assertEqual(engine.team_identity_report(league, save), engine._team_identity_report(self.league, save))
        self.assertIsNot(first, engine.team_identity_report(league, save))

    def test_the_transactions_strip_lists_the_same_rows(self):
        def slow(kind, also):
            """Every row filled in first, as before."""
            everything = engine.league_events_view(self.league, self.path, limit=10**6, prepared_save=self.save)["events"]
            return {e["id"] for e in everything if engine.league_event_kind_matches(e, kind)}
        got = engine.league_events_view(self.league, self.path, limit=10**6, kind="transactions", prepared_save=self.save)
        self.assertEqual({e["id"] for e in got["events"]}, slow("transactions", None))
        self.assertTrue(got["events"])
        both = engine.league_events_view(self.league, self.path, limit=20, kind="transactions", prepared_save=self.save, also=("honor", 5))
        self.assertLessEqual(sum(e["kind"] == "honor" for e in both["events"]), 5)

    def test_the_finders_shared_lookups_do_not_change_its_offers(self):
        league = tx.with_transaction_context({**self.league})
        mine = self.save["meta"]["user_team_id"]
        team = tx.team_by_id(league, mine)["abbrev"]
        roster = sorted((p for p in league["players"] if p.get("team_id") == mine), key=lambda p: (-(p.get("minutes_projection") or 0), p["id"]))
        other = next(t["abbrev"] for t in league["teams"] if t["id"] != mine)
        for buyer_is_ai in (False, True):
            ask = lambda lg: plain(tx.find_trade_for_assets(lg, team, [{"kind": "player", "value": roster[4]["name"]}],
                                                            for_team=other, limit=3, seed=7, ai_buyer=buyer_is_ai))
            with patch.object(tx, "with_finder_memos", side_effect=lambda lg: lg):
                without = ask(league)
            with_them = ask(tx.with_finder_memos(league))
            self.assertEqual(with_them, without)
            self.assertEqual(ask(tx.with_finder_memos(league)), without, "a second search starts clean")

    def test_a_players_kept_card_has_his_own_position_group_whoever_asks_first(self):
        from nba_gm_data import pair_fit
        from nba_gm_data.stage2 import cards
        rows = [p for p in self.league["players"] if p.get("team_id") and not p.get("_inactive_player")][:60]
        cards._CARD_CACHE.clear()
        groups = {pair_fit._group(p) for p in rows}
        self.assertEqual(groups, {"guard", "wing", "big"})
        for player in rows:
            card = playoff_level.card(self.league, player)
            if card is not None:
                self.assertEqual(card.group, pair_fit._group(player), player["name"])

    def test_the_draft_boards_prepared_once_give_the_same_answers(self):
        league = tx.with_transaction_context({**self.league})
        year = str(league["draft_classes"][0]["season"])
        pick = next(p for p in league["draft_picks"] if str(p.get("season")) == year and p.get("round") == 1)
        teams = [t["abbrev"] for t in league["teams"]][:4]
        held = draft.held_draft_context(league)
        self.assertIs(draft.with_draft_context(held), held)
        for team in teams:
            full = draft.pick_recommendations(league, team, pick["id"], limit=200)["recommendations"]
            self.assertEqual(plain(draft.pick_recommendations(held, team, pick["id"], limit=2)["recommendations"]), plain(full[:2]))
            order = [rec["entry"]["prospect_id"] for rec in full]
            self.assertEqual(draft.pick_board_order(held, team, pick["id"]), order)
            self.assertEqual([play.draft_target_board_rank(held, team, pick["id"], pid, 1) for pid in (order[0], order[7], "nobody", None)],
                             [1, 8, 99, 99])
        moved = {**held, "teams": [dict(team) for team in held["teams"]]}   # another table: worked out afresh
        self.assertIsNot(draft.with_draft_context(moved), moved)


if __name__ == "__main__":
    unittest.main()
