# REAL-TIME-CLOCK: days pass by themselves

Progress: 1/3 - engine done; on-screen clock being built

## What the user asked for
Round 3 notes and answers in `playtest-notes-round3-1203.md`: a prominent clock at the top, offers arriving while idle, games at their
scheduled times, the next day starting by itself, speed and off switch in Settings. A day is about 2 minutes. The user's own games play at
tip-off like everyone else's, with no pause before them. The clock pauses by itself only during contract or trade talks. On for new saves.

## Engine (done, `src/nba_gm_data/day_clock.py`)
- The save's date is the last finished day. The clock runs the NEXT one, `home.day_clock`: `{date, games: [{game_id, tip_off, played,
  home_team_id, away_team_id}]}`. `tip_off` is minutes after midnight Eastern; at most three different times a day, some days none.
- `advance_save {days: 1, tipoff_through: <minutes>}` plays the games due by then. The date stays. Under 2 seconds.
- `advance_save {days: 1}` finishes the day: any games left, then the front offices' work (trade offers to the user arrive here).
- Both can come back with the usual stops (trade deadline, rookie options, lottery, postseason) or raise for a required decision.
- Settings: `home.game_settings.real_time_clock` and `day_seconds` (60, 120, 240 or 480), saved with `update_game_settings`.
- Ten days in parts against ten whole days on a copy of the playtest save: same games, almost identical records.
- Known gap: a player traded between two tip-offs could play twice that day.
