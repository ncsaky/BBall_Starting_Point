"""S2-BIGS-MINUTES: made-up prospects' converted profiles take real NBA players' shape for their position.

Before the correction, made-up big men's offensive rebounding and rim deterrence sat far under real bigs' (relative to
their own profile), guards' rim deterrence 20 points under, and made-up bigs crashed the offensive glass on 44% of
chances against 58% for real bigs of the same ability, so the league's offensive-rebound share slid as they took over.
"""
import statistics as st
import unittest

from nba_gm_data import draft, input_estimator as ie
from nba_gm_data.box_rates import flatten_inputs
from nba_gm_data.resource_paths import game_resource_root

# Classes the table was not fitted on (it was fitted on 2030-34, seeds 1-4).
HELD_OUT = (("2035", 5), ("2036", 6))


def class_profiles(shape=None):
    saved = draft.PROSPECT_POSITION_SHAPE
    if shape is not None:
        draft.PROSPECT_POSITION_SHAPE = shape
    try:
        out = []
        for year, seed in HELD_OUT:
            records = draft.generate_draft_class_records(year, seed=seed, talent_model=True)
            values, objects = {}, {}
            for trait in records["draft_prospect_traits"]:
                values.setdefault(trait.prospect_id, {})[trait.trait_key] = trait.value
                objects.setdefault(trait.prospect_id, []).append(trait)
            for prospect in sorted(records["draft_prospects"], key=lambda p: p.rank)[:60]:
                converted = draft.nba_trait_values_from_prospect(
                    values[prospect.id], prospect.current_ability, prospect.potential, prospect.position,
                    prospect.archetype, talent_model=True)
                out.append((prospect, values[prospect.id], converted, objects[prospect.id]))
        return out
    finally:
        draft.PROSPECT_POSITION_SHAPE = saved


def relative_shape(rows):
    """Mean of (trait minus the player's own mean trait) by (position family, trait)."""
    table = {}
    for family, traits in rows:
        mean = st.fmean(traits.values())
        for key, value in traits.items():
            table.setdefault((family, key), []).append(value - mean)
    return {key: st.fmean(values) for key, values in table.items()}


class ProspectPositionShapeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        real = ie._real_reference_players(str(game_resource_root()))
        cls.real = relative_shape([(ie._position(player), traits) for _, player, _, traits, _ in real])
        cls.after = class_profiles()
        cls.before = class_profiles({})

    def gaps(self, rows):
        shape = relative_shape([(draft.generated_position_family(p.position), conv) for p, _, conv, _ in rows])
        return {key: value - self.real[key] for key, value in shape.items()}

    def test_made_up_profiles_take_real_players_shape_by_position(self):
        before, after = self.gaps(self.before), self.gaps(self.after)
        shaped = [key for key in after if key[1] != "stamina_cardio"]
        self.assertGreater(st.fmean(abs(before[key]) for key in shaped), 3.5)
        self.assertLess(st.fmean(abs(after[key]) for key in shaped), 1.8)
        for key in (("big", "offensive_rebounding"), ("big", "rim_deterrence"), ("guard", "rim_deterrence"),
                    ("guard", "shooting_range"), ("big", "handle_pressure")):
            self.assertGreater(abs(before[key]), 8.0, key)
            self.assertLess(abs(after[key]), 3.5, key)

    def test_stamina_is_left_as_generated(self):
        # It sets conditioning, which for real players is measured from their own minutes (see the fit script).
        for (_, _, after, _), (_, _, before, _) in zip(self.after, self.before):
            self.assertEqual(after["stamina_cardio"], before["stamina_cardio"])

    def test_overall_level_is_unchanged(self):
        for (_, _, after, _), (_, _, before, _) in zip(self.after, self.before):
            self.assertAlmostEqual(st.fmean(after.values()), st.fmean(before.values()), delta=0.1)

    def test_made_up_bigs_crash_the_glass_more_like_real_bigs(self):
        bigs = [(p, objects) for p, _, _, objects in self.after if draft.generated_position_family(p.position) == "big"]
        self.assertGreater(len(bigs), 20)

        def crash(shape):
            saved = draft.PROSPECT_POSITION_SHAPE
            draft.PROSPECT_POSITION_SHAPE = shape
            ie._generated_definition_inputs.cache_clear()
            try:
                return st.fmean(flatten_inputs(ie.estimate_prospect_inputs(p, objects).to_dict()["inputs"])["T12"]
                                for p, objects in bigs)
            finally:
                draft.PROSPECT_POSITION_SHAPE = saved
                ie._generated_definition_inputs.cache_clear()

        before, after = crash({}), crash(draft.PROSPECT_POSITION_SHAPE)
        # Real bigs of the same ability (44-64) crash on about .58 of chances.
        self.assertLess(before, .46)
        self.assertGreater(after, before + .04)

    def test_real_prospects_keep_their_college_based_profile(self):
        self.assertEqual(draft.prospect_origin({"source_ids": ["src_barttorvik_college_prospects_v1"]}), "real_prospect")
        self.assertEqual(draft.prospect_origin({"source_ids": ["src_talent_balance_v2"]}), "generated")
        prospect, raw, _, _ = next(row for row in self.after if draft.generated_position_family(row[0].position) == "big")
        args = (raw, prospect.current_ability, prospect.potential, prospect.position, prospect.archetype)
        real = draft.nba_trait_values_from_prospect(*args, talent_model=True, origin="real_prospect")
        saved = draft.PROSPECT_POSITION_SHAPE
        draft.PROSPECT_POSITION_SHAPE = {}
        try:
            plain = draft.nba_trait_values_from_prospect(*args, talent_model=True)
        finally:
            draft.PROSPECT_POSITION_SHAPE = saved
        self.assertEqual(real, plain)

    def test_growth_room_keeps_the_uncorrected_profile(self):
        prospect, raw, converted, _ = next(row for row in self.after if draft.generated_position_family(row[0].position) == "big")
        player = {"id": "rookie_test", "position": prospect.position, "source_ids": list(prospect.source_ids)}
        body = {"current_ability": prospect.current_ability, "potential": prospect.potential,
                "archetype": prospect.archetype, "source_ids": list(prospect.source_ids)}
        traits = [{"trait_key": k, "value": v} for k, v in raw.items()]
        records = {r["trait_key"]: r for r in draft.rookie_trait_records(player, body, traits)}
        shape = draft.position_shape("generated", prospect.position)
        rim = records["rim_deterrence"]
        self.assertAlmostEqual(rim["value"], round(min(95, converted["rim_deterrence"]), 2), places=2)
        entry = rim["components"]["career_capacity"]["entry_value"]
        self.assertAlmostEqual(entry, min(95, converted["rim_deterrence"] - shape["rim_deterrence"]), places=2)


if __name__ == "__main__":
    unittest.main()
