# SAVE-BACKUP-SPEED: saving no longer stops to zip a backup

Progress: 6/6 - done, ready for review

Owner: Claude (side session), branch `claude/jovial-wiles-83b343`. Committed on the branch; not pushed or merged
(the coordinator merges).

**TL;DR**
- Every action that saves (a signing, a roster move, a setting, each sim step) spent about 1 second making the
  "previous save" backup. It now takes about a thousandth of a second, so a save write drops from 1.5 to 0.5 seconds.
- "Recover previous save" still goes back one real move. Checked on a copy of your save, history included, and in
  tests that kill the game in the middle of saving.
- No game outcome changes: only how the backup copy is made.

## Timings, before and after

Copy of the 2028 Washington save (16 MB save file, 58 MB history), same script on the old and new code, laptop busy
(load about 7):

| | Before | After |
|---|---|---|
| The previous-save backup | 1.04 s | 0.001 s |
| One whole save write | 1.49 s | 0.52 s |
| A save that also starts an older restore point | 1.09 s | 0.008 s, then about half a second in the background |
| "Recover previous save" (rarely used) | 2.7 s | 3.0 s (about the same) |

The 0.5 seconds left in a write is reading and checking the current save and writing the new one. That was not part
of this task.

## Where the time went

One backup, about 0.94 seconds:

| Step | Seconds |
|---|---|
| Squashing the files into a zip | 0.29 |
| Loading the copy again to check it | 0.24 |
| Copying the history database | 0.23 |
| Writing out the save as text (to check it) | 0.09 |
| Checksums | 0.04 |

## How it works now

- **Previous save:** a "clone" of the save file and the history file. This is a Mac disk feature: the copy is instant
  and shares the disk space with the original until one of them changes. A tiny record file, under the old backup's
  name, says which two copies are the previous save. It is swapped in with a single rename, and only then are the
  older copies deleted. So a crash leaves either the old previous save or the new one, never half of one.
- **The five older restore points** (at most one every 10 minutes) are still compressed zips. For a big save
  (over 24 MB) the zipping now happens after the save has returned.
- **Exports** (the file you download or send) and problem reports are unchanged.
- Recovery accepts old-style zip backups too, so nothing is lost on switching.

## Things that are different

- **Disk space.** The folder now lists the previous save at full size (74 MB here, against a 10 MB zip before), but a
  clone takes no room when made (measured: cloning a 300 MB file used 0 MB, copying it used 300 MB). As the game saves
  again the old save file stops being shared, so the real extra room is roughly that file (16 MB here) plus the parts
  of the history that changed.
- Once a season the game compacts the history file. Until the next save, the previous copy then holds the whole old
  history.
- **On a disk that cannot clone** (not a Mac, or some external drives) it makes an ordinary copy and takes the full
  room. Forced on your save, that backup took 0.07 seconds, still far less than before.
- **Copying a save folder by hand:** the previous save is now three files (`…previous.nbagm.zip` and two
  `….previous-….` files). Copy them together; without them, recovery says part of it is missing.
- An **older copy of the game** cannot recover from a new-style previous save (it says the backup is invalid). Its
  next save writes its own again.
- Recovery no longer compares checksums for the previous save. It checks the file sizes and then runs the same full
  check of the save and its history as before.

## Tests

- New module `tests/test_previous_save_snapshot.py`, 9 tests: recovery goes back exactly one save; damage inside the
  live files does not reach the previous copy; rows still in the history database's side log are included; the game
  killed at five points in the middle of a save always leaves a whole previous save; a disk that cannot clone; a
  failed record write; a background restore point; a record uploaded or edited to point elsewhere is refused.
- Save and recovery modules in full, including the slow test that kills the game at each step of a recovery: pass.
- Quick suite: 3,822 tests, no failures (81 skipped). Browser tests: all pass.
- On a copy of your save: after a move, recovery gave back exactly the earlier state, history rows included, and the
  restore point zipped in the background restored the same state.
- **The full suite has not been run** (190 slow tests are left out of the quick run; it runs on GitHub before the
  merge).

## Files

`src/nba_gm_data/save_recovery.py` (the clone-based previous save, restore points zipped from it),
`src/nba_gm_data/save.py` (comment only), `tests/test_previous_save_snapshot.py` (new),
`tests/test_save_recovery.py` (reads the previous save through a helper; the "backup fails" test now fails the clone).

## Left alone

- Trade-talk chat still makes no restore point. Speed is no longer a reason; keeping "previous save" at your last
  real move still is.
