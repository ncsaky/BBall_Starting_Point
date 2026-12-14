"""TALK-REPLY-SPEED: a reply in a trade talk no longer rebuilds the league from the save (app_actions.talk_league,
write_talk_save; docs/agents/tasks/talk-reply-speed.md).

Before, every reply built the league from the save to answer, wrote the save, then built it again to draw the inbox,
and the next reply built it again (about 3 to 6 seconds on a late save). Now one league serves the reply and the
inbox, and is kept for the next reply while the save is untouched. These tests hold the speed-up to its promise:

* the answers, the saved game and the inbox are the same as when the league is built fresh every time;
* the kept league is the same league a fresh build from the saved game gives;
* the league is built once for a run of replies, and again after anything else writes the save;
* a reply leaves no restore point behind (the chat is not something you roll back to); an accepted trade still does.
"""
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from nba_gm_data import app_actions as actions
from nba_gm_data import transactions as tx
from nba_gm_data.app_actions import AppActionError, load_app_canonical
from nba_gm_data.history_store import history_sidecar_path
from nba_gm_data.save import (canonical_with_save, create_league_save, ensure_league_save_defaults, load_save,
                              queue_user_trade_offers, write_save)

ROOT = Path(__file__).resolve().parents[1]
NAME = "talks.json"


def stripped(value):
    """The save without the ids every write replaces."""
    if isinstance(value, dict):
        return {k: stripped(v) for k, v in value.items() if k not in {"save_snapshot_id", "snapshot_id"}}
    if isinstance(value, list):
        return [stripped(v) for v in value]
    return value


def as_json(value):
    return json.loads(json.dumps(value, sort_keys=True, default=str))


class TalkReplyLeagueTests(unittest.TestCase):
    """A real new league with one team's offer in the inbox, copied for each test."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.canonical = load_app_canonical(ROOT)
        cls.base = Path(cls.tmp.name) / "base" / NAME
        cls.base.parent.mkdir()
        create_league_save(ROOT, cls.canonical, "NOP", cls.base, seed=11)
        save = ensure_league_save_defaults(load_save(cls.base), cls.canonical)
        league = tx.with_transaction_context(canonical_with_save(cls.canonical, save))
        cls.user = save["meta"]["user_team_id"]
        abbrev = tx.team_by_id(league, cls.user)["abbrev"]
        roster = sorted((p for p in league["players"] if p.get("team_id") == cls.user),
                        key=lambda p: -float(p.get("overall") or 0))
        cls.found = None
        for player in roster[:10]:
            report = tx.find_trade_for_assets(league, abbrev, [{"kind": "player", "id": player["id"]}], abbrev,
                                              limit=4, seed=3)
            for candidate in report["candidates"]:
                partner = next(e for e in candidate["evaluations"] if e["perspective_team_id"] != cls.user)
                if partner.get("accepted") and candidate["legality"]["status"] == "legal":
                    cls.found = tx.mark_ai_trade_accepted(candidate)
                    break
            if cls.found:
                break
        if cls.found:
            queue_user_trade_offers(save, [cls.found], save["state"]["current_date"])
        write_save(cls.base, save)
        cls.history_name = history_sidecar_path(cls.base, load_save(cls.base)).name
        cls.copies = 0

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def setUp(self):
        if self.found is None:
            self.skipTest("no AI team would buy any of this roster's top ten on this date")
        actions._TALK_LEAGUE.clear()
        actions._READ_CACHE.clear()
        self.addCleanup(actions._TALK_LEAGUE.clear)
        self.addCleanup(actions._READ_CACHE.clear)

    def copy(self):
        """A private copy of the saved game (the manifest and its history file)."""
        type(self).copies += 1
        folder = Path(self.tmp.name) / f"copy{self.copies}"
        folder.mkdir()
        shutil.copy(self.base, folder / NAME)
        history = self.base.parent / self.history_name
        if history.exists():  # a new league has no history file until it has history to keep
            shutil.copy(history, folder / self.history_name)
        return folder / NAME

    def talk(self, path, *, fresh_each_time=False):
        """A short conversation on one copy: its best offer, anything else, asking for more, then walking away.
        Returns each reply. ``fresh_each_time`` is the old way: no kept league, and the inbox built again from the
        saved game after every reply."""
        proposal_id = self.found["proposal"]["id"]
        real_payload = actions.user_trade_offers_payload

        def old_payload(canonical, save_path, **kwargs):
            kwargs.pop("prepared_active", None)
            return real_payload(canonical, save_path, **kwargs)

        replies = []

        def reply(move, **extra):
            if fresh_each_time:
                actions._TALK_LEAGUE.clear()
                actions._READ_CACHE.clear()
            try:
                if fresh_each_time:
                    with patch.object(actions, "user_trade_offers_payload", old_payload):
                        answer = actions.trade_talk_action(self.canonical, path,
                                                           {"proposal_id": proposal_id, "move": move, **extra})
                else:
                    answer = actions.trade_talk_action(self.canonical, path,
                                                       {"proposal_id": proposal_id, "move": move, **extra})
            except AppActionError as exc:
                answer = {"status": "error", "message": str(exc)}
            replies.append((move, as_json(answer)))
            return answer

        def card(answer):
            return next((o for o in (answer.get("offers") or {}).get("offers", [])
                         if o["proposal"]["id"] == proposal_id), None)

        answer = reply("best_offer")
        shown = card(answer)
        if shown and "anything_else" in shown["talk"]["moves"]:
            proposal = (shown["talk"].get("current") or {}).get("proposal") or {}
            theirs = proposal["from_assets"] if proposal.get("from_team_id") != self.user else proposal["to_assets"]
            answer = reply("anything_else", unwanted=[theirs[0]["id"]] if theirs else [])
            shown = card(answer)
        if shown and "ask_more" in shown["talk"]["moves"]:
            answer = reply("ask_more")
            shown = card(answer)
        if shown:
            reply("walk_away")
        return replies

    # ------------------------------------------------------------------------------------------- same answers

    def test_replies_and_saved_game_match_a_league_built_fresh_every_time(self):
        kept, fresh = self.copy(), self.copy()
        a = self.talk(kept)
        b = self.talk(fresh, fresh_each_time=True)
        self.assertGreaterEqual(len(a), 2)
        self.assertEqual([m for m, _ in a], [m for m, _ in b])
        for (move, got), (_, want) in zip(a, b):
            self.assertEqual(got, want, f"the reply to {move} changed")
        self.assertEqual(as_json(stripped(json.loads(kept.read_text()))),
                         as_json(stripped(json.loads(fresh.read_text()))))

    def test_the_inbox_in_a_reply_is_what_a_fresh_read_of_the_saved_game_shows(self):
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        for move in ("best_offer", "ask_more"):
            answer = actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": move})
            actions._TALK_LEAGUE.clear()
            actions._READ_CACHE.clear()
            self.assertEqual(as_json(answer["offers"]), as_json(actions.user_trade_offers_payload(self.canonical, path)),
                             f"the inbox after {move}")
            if answer["status"] != "open":
                break

    def test_the_kept_league_is_the_league_a_fresh_build_gives(self):
        """What the next reply reuses is the league its own save would build: nothing in a reply changes what the
        league reads. Cache entries (names starting with an underscore) are the only thing allowed to differ."""
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        key = str(path.resolve())
        for move in ("best_offer", "anything_else", "ask_more"):
            extra = {}
            if move == "anything_else":
                current = next(o for o in actions.user_trade_offers_payload(self.canonical, path)["offers"]
                               if o["proposal"]["id"] == proposal_id)["talk"].get("current") or {}
                proposal = current.get("proposal") or {}
                theirs = proposal["from_assets"] if proposal.get("from_team_id") != self.user else proposal["to_assets"]
                if not theirs:
                    continue
                extra["unwanted"] = [theirs[0]["id"]]
            try:
                answer = actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": move, **extra})
            except AppActionError:
                continue
            self.assert_kept_league_is_fresh(actions._TALK_LEAGUE[key]["active"], path, f"after {move}")
            if answer["status"] != "open":
                break

    def assert_kept_league_is_fresh(self, held, path, when):
        rebuilt = tx.with_transaction_context(
            canonical_with_save(self.canonical, ensure_league_save_defaults(load_save(path), self.canonical)))
        kept_keys = {k for k in held if not str(k).startswith("_")}
        self.assertGreater(len(kept_keys), 20)
        self.assertEqual(kept_keys, {k for k in rebuilt if not str(k).startswith("_")})
        for name in sorted(kept_keys):
            self.assertEqual(held[name], rebuilt[name], f"{when}: the kept league's {name!r} differs")

    # ------------------------------------------------------------------------------------------- built once

    def builds(self, path, plan):
        """How many times the league was built from a save while these moves ran."""
        calls = []

        def counted(*args, **kwargs):
            calls.append(1)
            return canonical_with_save(*args, **kwargs)

        with patch.object(actions, "canonical_with_save", counted):
            plan()
        return len(calls)

    def test_the_league_is_built_once_for_a_run_of_replies(self):
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]

        def move(name):
            return lambda: actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": name})

        first = self.builds(path, move("best_offer"))
        self.assertEqual(first, 1)
        self.assertEqual(self.builds(path, move("ask_more")), 0, "the second reply built the league again")

    def test_another_write_to_the_save_means_the_next_reply_builds_afresh(self):
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": "best_offer"})
        other = ensure_league_save_defaults(load_save(path), self.canonical)
        write_save(path, other)  # something else saved the game: the kept league is for the save before it
        self.assertEqual(self.builds(path, lambda: actions.trade_talk_action(
            self.canonical, path, {"proposal_id": proposal_id, "move": "ask_more"})), 1)

    def test_the_read_cache_serves_the_first_reply_when_the_screens_already_built_the_league(self):
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        context = actions.dashboard_read_context(self.canonical, path)
        shared = actions.transaction_read_active(context)  # the screens built it
        self.assertEqual(self.builds(path, lambda: actions.trade_talk_action(
            self.canonical, path, {"proposal_id": proposal_id, "move": "best_offer"})), 0)
        # The reply worked in the screens' own league and left it the league its saved game would build.
        self.assertIs(actions._TALK_LEAGUE[str(path.resolve())]["active"], shared)
        self.assert_kept_league_is_fresh(shared, path, "after a reply in the read cache's league")

    def test_the_screens_after_a_reply_reuse_its_league_and_show_what_a_fresh_build_shows(self):
        """PASS1-1213: after a talk move the next screen read (a counteroffer's team lists, a player's page, Home)
        reuses the league that answered instead of rebuilding it, and every answer matches a fresh build."""
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        context = actions.dashboard_read_context(self.canonical, path)
        shared = actions.transaction_read_active(context)
        actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": "best_offer"})
        abbrevs = [tx.team_by_id(shared, self.user)["abbrev"],
                   tx.team_by_id(shared, self.found["proposal"]["to_team_id"] if self.found["proposal"]["from_team_id"] == self.user
                                 else self.found["proposal"]["from_team_id"])["abbrev"]]
        player_id = next(p["id"] for p in shared["players"] if p.get("team_id") == self.user)

        def screens():
            return as_json({
                "assets": [actions.team_assets_payload(self.canonical, path, abbrev) for abbrev in abbrevs],
                "card": actions.dispatch_app_action("player_card", {"save_name": path.stem, "player_id": player_id},
                                                    root=ROOT, save_dir=path.parent, canonical=self.canonical),
            })

        builds = []
        with patch.object(actions, "canonical_with_save", lambda *a, **k: builds.append(1) or canonical_with_save(*a, **k)):
            reused = screens()
        self.assertEqual(builds, [], "a screen read after the reply built the league again")
        self.assertIs(actions.dashboard_read_context(self.canonical, path)["dashboard_active"], shared)
        actions._TALK_LEAGUE.clear()
        actions._READ_CACHE.clear()
        self.assertEqual(reused, screens(), "the screens differ from a fresh build")

    def test_a_league_built_inside_the_reply_is_not_offered_to_the_screens(self):
        """Without the screens' league the reply builds its own, with no base league to pair it: the next read builds
        its own context as before."""
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": "best_offer"})
        self.assertIsNone(actions._TALK_LEAGUE[str(path.resolve())]["base"])
        self.assertEqual(self.builds(path, lambda: actions.dashboard_read_context(self.canonical, path)), 1)

    # ------------------------------------------------------------------------------------------- restore points

    def test_a_reply_leaves_no_restore_point_but_an_accepted_trade_does(self):
        path = self.copy()
        proposal_id = self.found["proposal"]["id"]
        with patch("nba_gm_data.save_recovery.preserve_previous_save") as preserved:
            answer = actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": "best_offer"})
            self.assertEqual(answer["status"], "open")
            preserved.assert_not_called()
            done = actions.trade_talk_action(self.canonical, path, {"proposal_id": proposal_id, "move": "accept"})
            self.assertEqual(done["status"], "applied")
            preserved.assert_called()
        self.assertNotIn(str(path.resolve()), actions._TALK_LEAGUE, "a trade changes the league: nothing is kept")

    def test_write_save_keeps_a_restore_point_unless_told_not_to(self):
        path = self.copy()
        save = ensure_league_save_defaults(load_save(path), self.canonical)
        with patch("nba_gm_data.save_recovery.preserve_previous_save") as preserved:
            write_save(path, save, restore_point=False)
            preserved.assert_not_called()
            write_save(path, save)
            preserved.assert_called_once()


if __name__ == "__main__":
    unittest.main()
