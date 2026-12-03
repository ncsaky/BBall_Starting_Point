# REAL-TIME-CLOCK: days pass by themselves

Progress: 3/3 - clock on screen, in final checks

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
- A player traded between two tip-offs sits out his new team's game that day (`sit_players_who_played`).

## On screen (done, `gui/day-clock.js`, `day-clock.css`)
- Calls go through `advance(payload, {quiet: true})`: no simulation mode, toast, recap or page change. A redraw waits while a window is
  open or a field is being edited.
- Pauses: contract and trade talks, a required decision, Welcome/tour/slideshows, a hidden page, multiplayer, the pause button.
  An injured starter shows its notice but does not stop the clock.
- Runs in preseason, regular season and playoffs (one round of games at 8 PM). Time of day is kept per save in the browser.
- It follows the main button's own list of required decisions (`GameProgress.blockingKey`) and resumes when they are answered. It also
  stops on the trade deadline and on the rookie-option deadline; play goes past them. After the Finals it shows only the date.

Seen live on review copies: regular-season days, deadline stop and play, season end into the play-in, the lottery, the Finals and the
celebration, a new save (clock on, waits for the Welcome), rookie options holding it.
