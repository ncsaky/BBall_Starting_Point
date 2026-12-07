"""One-line-per-team pick wording ("best of / worst of"): the words must match how the game settles the picks.

The data check builds a fresh league, then for every connected set of conditional picks reads each team's line back
into a rule (a small parser written here, independent of the code that wrote the words) and compares it with the
real settlement (``save.resolve_pick_obligations_for_year``) on every finishing order of the picks involved.
"""
from itertools import permutations
from pathlib import Path
import re
import tempfile
import unittest

from nba_gm_data import app_actions as aa, pick_wording
from nba_gm_data.pick_presentation import (_active, _connected_picks, _indexed_view, _pick_map, _subjects, _team,
                                            conditional_wording, draft_assets_display, pick_presentation, receiver_view,
                                            swap_presentation,
                                            wording_label)
from nba_gm_data.save import canonical_with_save, create_league_save

ROOT = Path(__file__).resolve().parents[1]


def read_rule(text):
    """'best of A, [worst of B, C]' -> function(rank_of_team) -> chosen team name."""
    def parse(source, at):
        match = re.compile(r"(best|worst) of ").match(source, at)
        if not match:
            name = re.compile(r"[A-Z]{2,4}").match(source, at)
            return (lambda rank, n=name.group(): n), name.end()
        parts, at = [], match.end()
        while True:
            if source[at] == "[":
                part, at = parse(source, at + 1)
                at += 1
            else:
                part, at = parse(source, at) if source[at:].startswith(("best of ", "worst of ")) else parse_name(source, at)
            parts.append(part)
            if source[at:at + 2] == ", ":
                at += 2
                continue
            break
        pick = min if match.group(1) == "best" else max
        return (lambda rank, parts=parts, pick=pick: pick((p(rank) for p in parts), key=lambda n: rank[n])), at

    def parse_name(source, at):
        name = re.compile(r"[A-Z]{2,4}").match(source, at)
        return (lambda rank, n=name.group(): n), name.end()

    rule, end = parse(text, 0)
    assert end == len(text), text
    return rule


def rank_phrase(text, names):
    """'second best of A, B, C' / 'the 2 worst of A, B, C' -> function(rank) -> set of team names."""
    ordinals = {"second": 2, "third": 3, "fourth": 4, "fifth": 5}
    pool = names
    match = re.match(r"(?:the (\d+) (best|worst)|(second|third|fourth|fifth) best) of ", text)
    if not match:
        return None
    if match.group(3):
        place = ordinals[match.group(3)] - 1
        return lambda rank: {sorted(pool, key=lambda n: rank[n])[place]}
    count = int(match.group(1))
    return lambda rank: set((sorted(pool, key=lambda n: rank[n]) if match.group(2) == "best" else sorted(pool, key=lambda n: -rank[n]))[:count])


def line_function(text, names):
    text = text.rstrip("*")
    if text.startswith(("two picks: ", "3 picks: ", "4 picks: ")):
        rules = [read_rule(part) for part in text.split(": ", 1)[1].split("; ")]
        return lambda rank: {r(rank) for r in rules}
    ranked = rank_phrase(text, names)
    if ranked:
        return ranked
    if text.startswith(("best of ", "worst of ")):
        rule = read_rule(text)
        return lambda rank: {rule(rank)}
    return lambda rank: {text}


class PickWordingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        canonical = aa.load_app_canonical(ROOT)
        with tempfile.TemporaryDirectory() as directory:
            save = create_league_save(ROOT, canonical, "MIL", Path(directory) / "mil_test.json", seed=7)
        cls.active = aa.with_transaction_context(canonical_with_save(canonical, save))
        cls.view = _indexed_view(cls.active)

    def groups(self):
        seen = {}
        for term in _active(self.view):
            terms, ids = _connected_picks(self.view, _subjects(term))
            seen.setdefault(tuple(ids), (term, terms))
        return seen

    def test_every_conditional_pick_reads_the_way_the_game_settles_it(self):
        checked = unreadable = 0
        for ids, (term, terms) in self.groups().items():
            wording = conditional_wording(self.view, list(ids))
            if wording is None:
                unreadable += 1
                continue
            picks = _pick_map(self.view)
            names = [_team(self.view, picks[pid]["original_team_id"]) for pid in wording["pick_ids"]]
            owners = {pid: picks[pid]["current_owner_team_id"] for pid in wording["pick_ids"]}
            runs = pick_wording.settlement_runs(
                [row for row in terms], owners, wording["pick_ids"], wording["round"], wording["season"])
            self.assertIsNotNone(runs, wording["prefix"])
            for line in wording["lines"]:
                rule = line_function(line["text"], names)
                misses = 0
                for rank_of, held in runs:
                    rank = {name: rank_of[i] for i, name in enumerate(names)}
                    got = {names[i] for i in held.get(line["team_id"], [])}
                    misses += rule(rank) != got
                allowed = int(len(runs) * 0.15) if line["text"].endswith("*") else 0
                self.assertLessEqual(misses, allowed, f"{wording['prefix']} {line['team']}: {line['text']}")
            checked += 1
        self.assertGreater(checked, 40)
        self.assertLessEqual(unreadable, 2)

    def test_the_user_example_reads_one_line_per_team_with_the_viewer_first(self):
        # 2030 round 1: POR may take the better of POR/MIL; MIL then takes the better of its pick and MIA's.
        mil = next(term for term in _active(self.view) if term["id"].endswith("-62"))
        wording = conditional_wording(self.view, _subjects(mil))
        lines = {line["team"]: line["text"] for line in wording["lines"]}
        self.assertEqual(lines["POR"], "best of POR, MIL")
        self.assertEqual(lines["MIL"], "best of MIA, [worst of POR, MIL]")
        self.assertEqual(lines["MIA"], "worst of POR, MIL, MIA")
        label = wording_label(wording, "team_mil")
        self.assertEqual(label.splitlines()[0], "2030 R1:")
        self.assertTrue(label.splitlines()[1].startswith("MIL: "))
        self.assertTrue(wording_label(wording, "team_por").splitlines()[1].startswith("POR: "))

    def test_the_receiving_team_is_told_only_what_it_would_get(self):
        def swap(season, first, second):
            return next(term for term in _active(self.view) if term.get("type") == "pick_swap" and term.get("round") == 1
                        and str(term.get("season")) == season
                        and [pid.split("-")[0].removeprefix("pick_") for pid in _subjects(term)[:2]] == [first, second])

        was = swap("2030", "was", "phx")
        self.assertEqual(receiver_view(self.view, "pick_swap", was["id"], "team_nyk"), "2030 R1 best of WAS, PHX")
        # A protection is said only for what it does to this team.
        mil = swap("2027", "mil", "nop")
        self.assertEqual(receiver_view(self.view, "pick_swap", mil["id"], "team_nyk"),
                         "2027 R1 best of MIL, NOP.\nIf NOP's pick is 1–4: nothing")
        self.assertEqual(was["current_rights_holder_team_id"], "team_was")   # looking moves nothing

    def test_protections_keep_a_plain_sentence_about_what_they_do(self):
        sas = next(term for term in _active(self.view) if term["id"].endswith("-37"))
        label = conditional_wording(self.view, _subjects(sas))
        self.assertTrue(any("1st pick" in note for note in label["notes"]))
        uta = next(term for term in _active(self.view) if term["id"].endswith("-55"))
        notes = " ".join(conditional_wording(self.view, _subjects(uta))["notes"])
        self.assertIn("goes to UTA unless it is picks 1–5", notes)
        self.assertIn("2032 R1 MIN", notes)

    def test_one_reading_everywhere_a_pick_is_shown(self):
        # The draft assets table (viewer first), the trade builder / offers (owner first) and the swap rows agree.
        term = next(term for term in _active(self.view) if term["id"].endswith("-62"))
        wording = conditional_wording(self.view, _subjects(term))
        from nba_gm_data.transactions import pick_display_label, pick_swap_display_label
        owned = next(pick for pick in self.view["draft_picks"] if pick["id"] in wording["pick_ids"] and pick.get("current_owner_team_id") == "team_mil")
        shown = pick_presentation(self.view, owned)["label"]
        self.assertEqual(shown.splitlines()[1].split(":")[0], "MIL")
        self.assertIn("MIL: best of MIA, [worst of POR, MIL]", pick_display_label(self.view, owned))
        self.assertIn("POR: best of POR, MIL", pick_swap_display_label(self.view, term))
        asset = {"kind": "pick_swap", "id": term["id"], "label": "x", "condition_summary": "",
                 "pick_presentation": swap_presentation(self.view, term)}
        shown = draft_assets_display(self.view, [asset], "team_mil")
        self.assertEqual(shown[0]["label"].splitlines()[1], "MIL: best of MIA, [worst of POR, MIL]")


if __name__ == "__main__":
    unittest.main()
