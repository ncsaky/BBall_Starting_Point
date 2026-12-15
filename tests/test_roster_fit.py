"""OFFER-PROTO-1215: what a player lets the team do and what it would lose (roster_fit.py), on the real league's cards.

The comparison says nothing about a roster that does not change, never counts a player out of the rotation, names a
teammate once, flags an option whose only provider leaves, and says less when someone who stays does the same thing."""
from __future__ import annotations

import json
import unittest
from pathlib import Path

from nba_gm_data import pair_fit as PF
from nba_gm_data import roster_fit as RF
from nba_gm_data.stage2.cards import build_card, means_for
from nba_gm_data.stage2.game_contexts import league_flat_inputs

ROOT = Path(__file__).resolve().parents[1]


class RosterFitTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        PF.warm(ROOT)
        cls.flats, cls.means, cls.ladder = league_flat_inputs(ROOT), means_for(ROOT), PF._ladder(ROOT)
        cls.targets = json.loads((ROOT / "data/calibration/nba_2025_26_targets.json").read_text())["players"]
        cls.teams = ["atl", "bos", "den", "gsw", "lal", "mem", "min", "nyk", "okc", "phi", "sas", "was"]
        cls.rosters = {team: cls.members(team) for team in cls.teams}
        cls.options = {team: RF.pair_options(ROOT, cls.rosters[team]) for team in cls.teams}

    @classmethod
    def minutes(cls, team):
        return {pid: float(t.get("minutes_per_game") or 0.0) for pid, t in cls.targets.items()
                if pid in cls.flats and pid.split("_", 1)[-1].startswith(team + "-")}

    @classmethod
    def members(cls, team, minutes=None, without=()):
        out = []
        for pid, mins in (minutes or cls.minutes(team)).items():
            if pid in without:
                continue
            flat = cls.flats[pid]
            height = float(flat.get("P01", 200.0))
            card = build_card(pid, pid, flat, cls.means, "big" if height >= 206 else "guard" if height <= 195 else "wing")
            name = pid.split("-", 1)[-1].replace("-", " ").title()
            out.append(RF.Member(pid, name, card, mins, {k: PF._pct(cls.ladder, k, v) for k, v in PF._traits(card).items()}))
        return sorted(out, key=lambda m: (-m.minutes, m.pid))

    def test_an_unchanged_roster_says_nothing(self):
        for team in self.teams[:4]:
            view = RF.compare(ROOT, self.rosters[team], self.members(team))
            self.assertEqual((view["pairs"], view["jobs"]), ([], []), team)

    def test_players_out_of_the_rotation_give_and_get_nothing(self):
        for team in self.teams:
            playing = {m.pid for m in RF.playing(self.rosters[team])}
            for (to, _key), providers in self.options[team].items():
                self.assertIn(to, playing)
                self.assertTrue(set(providers) <= playing)

    def test_the_only_provider_leaving_is_a_loss_named_for_the_teammate(self):
        found = 0
        for team in self.teams:
            for (to, key), providers in self.options[team].items():
                if key not in RF.PLUS or len(providers) != 1:
                    continue
                provider = next(iter(providers))
                after = self.members(team, without=[provider])
                if (to, key) in RF.pair_options(ROOT, after):
                    continue          # someone who stays now does it (the next-best defender takes their scorer)
                view = RF.compare(ROOT, self.rosters[team], after)
                rows = [r for r in view["pairs"] if r["teammate"] == to and r["key"] == key]
                self.assertEqual([r["status"] for r in rows], ["lost"], (team, to, key))
                self.assertIn(PF._first(next(m.name for m in self.rosters[team] if m.pid == provider)), rows[0]["text"])
                found += 1
                break
        self.assertGreater(found, 0)

    def test_a_teammate_who_does_the_same_thing_says_less(self):
        found = 0
        for team in self.teams:
            for (to, key), providers in self.options[team].items():
                if key not in RF.PLUS or len(providers) < 2:
                    continue
                provider = next(iter(providers))
                after = self.members(team, without=[provider])
                if (to, key) not in RF.pair_options(ROOT, after):
                    continue          # the rest of the lineup changed around them: no longer a clean test
                view = RF.compare(ROOT, self.rosters[team], after)
                rows = [r for r in view["pairs"] if r["teammate"] == to and r["key"] == key]
                self.assertEqual([r["status"] for r in rows], ["covered"], (team, to, key))
                grouped = RF.by_teammate(view["pairs"])
                self.assertTrue(next(g for g in grouped if g["player_id"] == to)["quiet"] or any(r["status"] != "covered" for r in view["pairs"] if r["teammate"] == to))
                found += 1
                break
        self.assertGreater(found, 0)

    def test_minutes_decide_who_is_in_the_rotation(self):
        team = self.teams[0]
        star = RF.playing(self.rosters[team])[0]
        benched = self.members(team, minutes={**self.minutes(team), star.pid: 0.0})
        gone = self.members(team, without=[star.pid])
        self.assertEqual(RF.compare(ROOT, self.rosters[team], benched)["pairs"], RF.compare(ROOT, self.rosters[team], gone)["pairs"])

    def test_each_teammate_is_named_once(self):
        for team in self.teams[:6]:
            for member in RF.playing(self.rosters[team])[:3]:
                view = RF.compare(ROOT, self.rosters[team], self.members(team, without=[member.pid]))
                names = [g["name"] for g in RF.by_teammate(view["pairs"])]
                self.assertEqual(len(names), len(set(names)))
                self.assertNotIn(member.name, names)

    def test_every_teammate_line_starts_with_the_teammate(self):
        # A line is shown after the teammate's name ("Murray-Boyles takes on tougher covers"): none may start with
        # another player's name.
        for text in RF.PAIR_TEXT.values():
            self.assertFalse(text.startswith("{"), text)


    # ---- Review, Dec 15: no size cap on the rotation, plural verbs, and cover that only arrives is not "still".
    def arrival(self, team, minutes=30.0):
        other = self.teams[(self.teams.index(team) + 1) % len(self.teams)]
        best = self.rosters[other][0]
        return RF.Member(best.pid, best.name, best.card, minutes, best.pct)

    def test_an_arrival_pushes_nobody_out_of_the_rotation(self):
        for team in self.teams:
            before = self.rosters[team]
            new = self.arrival(team)
            view = RF.compare(ROOT, before, [*before, new])
            self.assertEqual(view["left"], [], team)
            for row in view["pairs"]:
                self.assertTrue(set(row["moved"]) <= {new.pid}, (team, row["text"]))

    def test_two_named_teammates_take_a_plural_verb(self):
        found = 0
        for team in self.teams:
            for m in RF.playing(self.rosters[team]):
                for row in RF.gets(ROOT, self.rosters[team], m.pid):
                    if len(row["providers"]) > 1:
                        found += 1
                        self.assertNotRegex(row["text"], r"\b(takes|draws|protects)\b|'s shooting", row["text"])
        self.assertGreater(found, 0)

    def test_cover_only_from_arriving_players_says_instead_not_still(self):
        swaps = 0
        for team in self.teams[:6]:
            other = self.teams[(self.teams.index(team) + 1) % len(self.teams)]
            for out in RF.playing(self.rosters[team])[:5]:
                for incoming in self.rosters[other][:3]:
                    after = [*self.members(team, without=[out.pid]), RF.Member(incoming.pid, incoming.name, incoming.card, out.minutes, incoming.pct)]
                    view = RF.compare(ROOT, self.rosters[team], after)
                    self.assertEqual(view["left"], [out.pid])
                    for row in view["pairs"]:
                        if row["status"] != "covered":
                            continue
                        if all(p == incoming.pid for p in row["cover"]):
                            swaps += 1
                            self.assertIn("instead", row["text"])
                            self.assertNotIn("still", row["text"])
                        else:
                            self.assertIn("still", row["text"])
                            self.assertNotIn(incoming.pid, row["cover"][:1])
        self.assertGreater(swaps, 0)

if __name__ == "__main__":
    unittest.main()
