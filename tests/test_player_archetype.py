"""The player card's playstyle label (UI note 13): a few words in the style of NBA 2K build names, read from the
engine's own player inputs.

Two layers: made-up players whose profile leaves one answer (so a rule change that breaks the grammar shows up
without the league file), and the real league, where well-known players must keep labels that fit them, every
label stays short, and labels tell players apart.
"""
import json
from pathlib import Path
import unittest

from nba_gm_data import ratings_model as rm
from nba_gm_data.player_archetype import SKILL_GROUPS, classify, player_archetype

ROOT = Path(__file__).resolve().parents[1]
UNIVERSE = ROOT / "data/canonical/universe_2026_27_offseason.json"
INPUTS = ROOT / rm.INPUTS_FILE
USAGE = ("involvement", "three_rate", "three_share", "mid_rate", "mid_share", "rim_share", "drive_rate", "pass_rate",
         "post_rate", "pull_up", "movement", "roll", "pop", "cut_rate", "crash", "gamble", "contact_seek", "pace")
POSITION = {"guard": "PG", "wing": "SF", "big": "C"}


def profile(group, base=40, **values):
    """A made-up player: every skill and habit at `base` (league and size-group percentile alike), then `values`."""
    keys = list(SKILL_GROUPS) + [f"u_{key}" for key in USAGE]
    row = {key: float(base) for key in keys}
    row.update({key: float(value) for key, value in values.items()})
    return {"size": group, "f": dict(row), "c": dict(row), "position": POSITION[group]}


MADE_UP = {
    "rim runner": (profile("big", aerial=95, contact=80, screening=90, size=90, vertical=85, u_roll=95, u_rim_share=95,
                           u_involvement=35, u_three_share=5, three=10), {"Lob Threat", "Rim Runner"}),
    "movement shooter": (profile("wing", three=95, catch_three=96, u_three_share=95, u_three_rate=80, u_involvement=55,
                                 u_movement=95, mid=60), {"Off-Screen Shooter"}),
    "perimeter stopper": (profile("wing", perimeter_d=97, steal=90, team_d=85, u_involvement=25, three=45),
                          {"Clamp Thief", "Lockdown Defender"}),
    "on-ball engine": (profile("guard", passing=95, handle=95, three=92, mid=90, touch=85, drive=85, u_involvement=98,
                               u_pull_up=95, u_drive_rate=90, u_pass_rate=80, u_mid_share=60), {"Offensive Engine"}),
    "point center": (profile("big", passing=97, touch=85, post=80, three=70, mid=85, dreb=90, oreb=70, u_involvement=95,
                             u_pass_rate=95, u_post_rate=80, u_mid_share=60), {"Point Center"}),
    "rim protector": (profile("big", interior_d=97, size=95, length=95, dreb=90, team_d=85, u_involvement=20,
                              u_rim_share=60), {"Rim Protector"}),
}


class MadeUpPlayerTests(unittest.TestCase):
    def test_each_profile_gets_its_core_word(self):
        for name, (feat, nouns) in MADE_UP.items():
            with self.subTest(name):
                label = classify(feat)["label"]
                self.assertTrue(any(label.endswith(noun) for noun in nouns), label)

    def test_same_profile_same_label_every_time(self):
        for feat, _ in MADE_UP.values():
            self.assertEqual(classify(feat), classify(json.loads(json.dumps(feat))))

    def test_a_player_with_no_strength_still_gets_a_plain_label(self):
        self.assertEqual(classify(profile("wing", base=30))["label"], "Utility Wing")
        self.assertEqual(classify(profile("guard", base=30))["label"], "Combo Guard")
        # Every big at least rolls to the rim: that is the plain label for a big with nothing else.
        self.assertEqual(classify(profile("big", base=30))["label"], "Rim Runner")

    def test_every_word_says_what_it_means(self):
        for feat, _ in MADE_UP.values():
            result = classify(feat)
            self.assertEqual(" ".join(word["word"] for word in result["words"]), result["label"])
            self.assertTrue(all(word["meaning"] for word in result["words"]))

    def test_no_word_repeats_inside_a_label(self):
        for feat, _ in MADE_UP.values():
            words = [w.lower() for w in classify(feat)["label"].replace("-", " ").split() if w not in {"&", "3"}]
            self.assertEqual(len(words), len(set(words)), words)


@unittest.skipUnless((INPUTS.exists() or INPUTS.with_name(INPUTS.name + ".gz").exists()) and UNIVERSE.exists(),
                     "player inputs file not built yet")
class LeagueLabelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.league = json.loads(UNIVERSE.read_text())
        rm.install_inputs_model(cls.league, ROOT)
        cls.labels = {}
        for player in cls.league["players"]:
            result = player_archetype(cls.league, player["id"])
            if result:
                cls.labels[player["id"]] = result["label"]

    def test_well_known_players(self):
        expected = {
            "player_den-nikola-jokic": "Point Center",
            "player_min-rudy-gobert": "Rim Runner",
            "player_dal-daniel-gafford": "Lob Threat",
            "player_mia-klay-thompson": "Off-Screen Shooter",
            "player_okc-alex-caruso": "Clamp Thief",
            "player_nop-herbert-jones": "Clamp Thief",
            "player_nyk-og-anunoby": "3 & D Wing",
            "player_lac-brook-lopez": "Stretch Anchor",
            "player_mia-giannis-antetokounmpo": "Bulldozer",
            "player_okc-shai-gilgeous-alexander": "Offensive Engine",
        }
        for pid, noun in expected.items():
            with self.subTest(pid):
                self.assertTrue(self.labels[pid].endswith(noun), self.labels[pid])

    def test_labels_are_short(self):
        self.assertLessEqual(max(len(label.split()) for label in self.labels.values()), 7)

    def test_labels_tell_players_apart(self):
        # Hundreds of players, well over a hundred different labels, and no label covering more than one in ten.
        self.assertGreater(len(self.labels), 500)
        self.assertGreaterEqual(len(set(self.labels.values())), 120)
        counts = {}
        for label in self.labels.values():
            counts[label] = counts.get(label, 0) + 1
        self.assertLess(max(counts.values()), len(self.labels) / 10)

    def test_same_league_same_labels(self):
        again = {pid: player_archetype(self.league, pid)["label"] for pid in self.labels}
        self.assertEqual(again, self.labels)


if __name__ == "__main__":
    unittest.main()
