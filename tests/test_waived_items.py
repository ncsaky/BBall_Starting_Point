import unittest

from nba_gm_data.contract_protection import waived_items


def save():
    return {"waived_salary_obligations": [
        {"id": "a", "team_id": "team_mil", "player_id": "p1", "player_name": "Damian Lillard", "type": "imported_waived_stretch",
         "seasons": [{"season": "2026-27", "salary": 22516603, "unverified_reserve": 22516603},
                     {"season": "2027-28", "salary": 22516603, "unverified_reserve": 22516603}]},
        {"id": "b", "team_id": "team_mil", "player_id": "p2", "player_name": "Ben Sheppard", "seasons": [{"season": "2026-27", "salary": 5031669.0}]},
        {"id": "c", "team_id": "team_ind", "player_id": "p3", "player_name": "Other Team", "seasons": [{"season": "2026-27", "salary": 1.0}]},
    ]}


class WaivedItemsTests(unittest.TestCase):
    def test_each_waived_contract_names_its_player_kind_and_last_year(self):
        items = waived_items(save(), "team_mil", "2026-27")
        self.assertEqual([i["name"] for i in items], ["Damian Lillard", "Ben Sheppard"])
        self.assertEqual(items[0]["kind"], "Waived and stretched")
        self.assertEqual(items[0]["last_season"], "2027-28")
        self.assertEqual(items[1]["kind"], "Waived")
        self.assertEqual(sum(i["amount"] for i in items), 22516603 + 5031669.0)

    def test_the_kind_follows_what_happened_to_the_contract(self):
        # A plain waiver's status mentions "stretch" ("no claim, buyout, set-off or stretch applied") but isn't one.
        statuses = {"p4": "no_claim_buyout_setoff_or_stretch_applied", "p5": "cap_stretched_total_obligation_preserved",
                    "p6": "gross_stretch_reserve_pending_verified_setoff", "p7": "fixed_buyout_applied_after_clearance"}
        data = {"waived_salary_obligations": [
            {"id": pid, "team_id": "team_mil", "player_id": pid, "player_name": pid, "relief_status": status,
             "seasons": [{"season": "2026-27", "salary": 1_000_000.0}]} for pid, status in statuses.items()]}
        kinds = {i["player_id"]: i["kind"] for i in waived_items(data, "team_mil", "2026-27")}
        self.assertEqual(kinds, {"p4": "Waived", "p5": "Waived and stretched", "p6": "Waived and stretched",
                                 "p7": "Bought out"})

    def test_a_season_after_the_schedule_has_no_items(self):
        self.assertEqual(waived_items(save(), "team_mil", "2028-29"), [])


if __name__ == "__main__":
    unittest.main()
