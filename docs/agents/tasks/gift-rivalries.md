# GIFT-RIVALRIES: the game remembers who beat whom

Progress: 4/6 - waiting for the coordinator's "go" to test in the game

## Resume state
- Code: `rivalries.py`, team page Rivals table, Today storylines (+ "Rivals" filter), bracket rematch line, playoff news.
- Real history: `data/canonical/playoff_series_2025_26.json` (`scripts/build_playoff_series_2025_26.py`).
- Focused tests pass: `tests.test_rivalries`, `tests.test_display_payloads`, `home_front.test.cjs`.
- Left: all browser tests, screenshots on a copy of was_565705397 (port 8793), cache tags in `gui/index.html`,
  report here, board row to review, final commit.
