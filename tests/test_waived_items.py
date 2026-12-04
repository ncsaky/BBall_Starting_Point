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

    def test_a_season_after_the_schedule_has_no_items(self):
        self.assertEqual(waived_items(save(), "team_mil", "2028-29"), [])


if __name__ == "__main__":
    unittest.main()
