"""Scouts' notes for generated draft prospects (display only)."""

import unittest

from nba_gm_data.prospect_notes import generated_scouting_notes

REFERENCE = {key: 60.0 for key in (
    "shooting", "release", "range", "creation", "handle", "passing", "iq", "rim_pressure", "athleticism",
    "lateral_agility", "defense", "steal", "block", "rebounding", "stamina",
)}


class GeneratedScoutingNotesTest(unittest.TestCase):
    def test_names_what_stands_out_above_and_below_his_own_level(self):
        ratings = {key: 50.0 for key in REFERENCE}
        ratings.update(shooting=62.0, release=61.0, athleticism=58.0, handle=40.0, passing=42.0)
        notes = generated_scouting_notes({"id": "p1", "position": "SG", "age": 20, "height_inches": 77}, ratings, REFERENCE)
        likes, concerns = notes["strengths"], notes["weaknesses"]
        self.assertIn(likes[0], ("shooting touch", "catch-and-shoot jumper", "pure stroke"))
        self.assertEqual(len([note for note in likes if note in ("quick release", "compact shooting motion")]), 0,
                         "one note per part of the game: release is shooting too")
        self.assertIn(likes[1], ("explosive leaper", "vertical pop", "fluid athlete"))
        self.assertIn(concerns[0], ("loose handle", "ball security"))
        self.assertIn(concerns[1], ("decision-making", "vision as a passer"))

    def test_even_a_flat_profile_names_his_best_and_worst_two(self):
        ratings = {key: 55.0 for key in REFERENCE}
        ratings.update(rebounding=56.0, block=55.8, handle=54.0, defense=54.5)
        notes = generated_scouting_notes({"id": "p2", "position": "SF", "age": 20}, ratings, REFERENCE)
        self.assertEqual(len(notes["strengths"]), 2)
        self.assertEqual(len(notes["weaknesses"]), 2)

    def test_size_and_age_notes(self):
        ratings = {key: 50.0 for key in REFERENCE}
        small_old = generated_scouting_notes({"id": "p3", "position": "PG", "age": 23, "height_inches": 72}, ratings, REFERENCE)
        self.assertEqual(small_old["weaknesses"][0], "small for a guard")
        self.assertIn("older prospect", small_old["weaknesses"])
        big_young = generated_scouting_notes({"id": "p4", "position": "C", "age": 18.5, "height_inches": 85}, ratings, REFERENCE)
        self.assertEqual(big_young["strengths"][0], "size and length inside")
        self.assertIn("young for the class", big_young["strengths"])

    def test_same_prospect_always_reads_the_same(self):
        ratings = {key: 50.0 + index for index, key in enumerate(REFERENCE)}
        prospect = {"id": "p5", "position": "PF", "age": 20, "height_inches": 81}
        self.assertEqual(generated_scouting_notes(prospect, ratings, REFERENCE), generated_scouting_notes(prospect, ratings, REFERENCE))

    def test_no_ratings_no_notes_beyond_size_and_age(self):
        self.assertEqual(generated_scouting_notes({"id": "p6", "position": "SF", "age": 20}, {}, REFERENCE),
                         {"strengths": [], "weaknesses": []})


if __name__ == "__main__":
    unittest.main()
