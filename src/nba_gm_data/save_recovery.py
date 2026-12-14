"""Portable, validated local save snapshots and atomic recovery publication.

Exports, checkpoints and restore staging are zip archives holding a JSON manifest
and its history database. The automatic previous save, rewritten on every save
write, is kept as copy-on-write clones of those two files (and SQLite's
write-ahead log when it holds anything), named by a tiny record that replaces the
previous one in a single rename. The clones are taken under the save lock, when
nothing is writing either file.

Restore publishes a new history filename before switching the manifest, so
interruption cannot pair old JSON with replacement history.
"""

from __future__ import annotations

import hashlib
import io
import json
import logging
import os
import re
from pathlib import Path
import shutil
import sqlite3
import stat
import sys
import tempfile
import threading
import uuid
import zipfile
import zlib
from contextlib import closing, contextmanager
from typing import Any, BinaryIO

from .save_locking import fsync_directory, save_lock


LOG = logging.getLogger(__name__)

BACKUP_FORMAT = "nba_gm_backup_v1"
# The record kept at previous_backup_path: it names clone files beside the save instead of holding their contents.
SNAPSHOT_FORMAT = "nba_gm_local_snapshot_v1"
# Member of that record -> suffix of the clone, "<save>.json.previous-<32 hex>.<suffix>".
SNAPSHOT_SUFFIXES = {"save.json": "save", "history.sqlite3": "history", "history.sqlite3-wal": "history-wal"}
PREVIOUS_SUFFIX = ".previous.nbagm.zip"
# A checkpoint of a save this large is zipped after the write has returned (smaller ones take a fraction of a second).
BACKGROUND_CHECKPOINT_BYTES = 24 * 1024 * 1024
MAX_ARCHIVE_BYTES = 128 * 1024 * 1024
MAX_EXPANDED_BYTES = 512 * 1024 * 1024
# Local recovery is file-backed, not a browser upload or an in-memory archive.
MAX_LOCAL_ARCHIVE_BYTES = 4 * 1024 * 1024 * 1024
MAX_LOCAL_EXPANDED_BYTES = 16 * 1024 * 1024 * 1024
COPY_CHUNK_BYTES = 1024 * 1024
MAX_METADATA_BYTES = 64 * 1024
MAX_MANIFEST_BYTES = 512 * 1024 * 1024


class SaveRecoveryError(ValueError):
    pass


SEASON_ARCHIVE_MEMBER = re.compile(r"^season-\d{4}-\d{2}\.json\.gz$")


def season_archive_member(label: str) -> str:
    return f"season-{label}.json.gz"


def headless_run() -> bool:
    """True in a scripted run with no player at the screen (multi-season probes, speed checks, soak runs).

    Set ``NBA_GM_HEADLESS=1`` in the runner. It switches off work only a person benefits from: the automatic
    previous-save backup here, and the home-screen data the action handlers build after each step
    (``app_actions.dashboard_snapshot_payload``). The save file and every result are the same either way; the game
    itself never sets it."""
    return os.environ.get("NBA_GM_HEADLESS") == "1"


def previous_backup_path(path: str | Path) -> Path:
    target = Path(path)
    return target.with_name(target.name + PREVIOUS_SUFFIX)


def _load_clonefile():
    """macOS's copy-on-write ``clonefile``, or None where there is none."""
    if sys.platform != "darwin":
        return None
    try:
        import ctypes

        function = ctypes.CDLL(None, use_errno=True).clonefile
        function.argtypes = (ctypes.c_char_p, ctypes.c_char_p, ctypes.c_uint32)
        function.restype = ctypes.c_int
    except (ImportError, OSError, AttributeError):
        return None
    return function


_CLONEFILE = _load_clonefile()


def clone_file(source: Path, destination: Path) -> None:
    """Copy ``source`` to the new path ``destination``; later changes to either do not reach the other.

    On a Mac's disk this is a copy-on-write clone: about a millisecond at any size, and no extra room until one side
    changes. Elsewhere, and from one disk to another, it is an ordinary copy."""
    if _CLONEFILE is not None and _CLONEFILE(os.fsencode(source), os.fsencode(destination), 0) == 0:
        return
    shutil.copy2(source, destination)
    with open(destination, "rb+") as handle:
        os.fsync(handle.fileno())


def _snapshot_name(save_name: str) -> re.Pattern:
    suffixes = "|".join(SNAPSHOT_SUFFIXES.values())
    return re.compile(rf"^{re.escape(save_name)}\.previous-[0-9a-f]{{32}}\.(?:{suffixes})$")


def _snapshot_record(source: Path | BinaryIO) -> dict[str, Any] | None:
    """The record naming clone files, or None for a whole archive (or anything unreadable)."""
    try:
        with zipfile.ZipFile(source) as archive:
            if archive.namelist() != ["backup.json"]:
                return None
            oversized = archive.getinfo("backup.json").file_size > MAX_METADATA_BYTES
            record = None if oversized else json.loads(archive.read("backup.json"))
    except (ValueError, OSError, RuntimeError, EOFError, zipfile.BadZipFile, NotImplementedError, zlib.error):
        return None
    if oversized:
        raise SaveRecoveryError("Backup metadata exceeds its size limit.")
    return record if isinstance(record, dict) and record.get("format") == SNAPSHOT_FORMAT else None


def _recorded_files(previous: Path) -> set[str]:
    members = (_snapshot_record(previous) or {}).get("members")
    if not isinstance(members, dict):
        return set()
    return {str(row.get("file")) for row in members.values() if isinstance(row, dict)}


def _publish_previous_snapshot(target: Path, loaded: dict) -> None:
    """Keep the save as it is now as the previous save: clones of its files, then the record that names them.

    The record takes the old previous save's place in one rename, so a crash at any point leaves either the old
    previous save or the new one, each with all of its files."""
    from .history_store import history_sidecar_path

    sources = {"save.json": target}
    if loaded.get("history_store"):
        database = history_sidecar_path(target, loaded)
        sources["history.sqlite3"] = database
        log = database.with_name(database.name + "-wal")
        # Committed rows SQLite has not folded into the database yet (a reader was open when the writer closed).
        if log.exists() and log.stat().st_size:
            sources["history.sqlite3-wal"] = log
    previous = previous_backup_path(target)
    prefix = f"{target.name}.previous-{uuid.uuid4().hex}."
    copies: list[Path] = []
    try:
        members = {}
        for member, source in sources.items():
            copy = target.with_name(prefix + SNAPSHOT_SUFFIXES[member])
            copies.append(copy)
            clone_file(source, copy)
            members[member] = {"file": copy.name, "size": copy.stat().st_size}
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr("backup.json", json.dumps({"format": SNAPSHOT_FORMAT, "members": members}, sort_keys=True))
        atomic_write_bytes(previous, output.getvalue())
    except BaseException:
        if _recorded_files(previous) != {copy.name for copy in copies}:   # the new record never went live
            for copy in copies:
                copy.unlink(missing_ok=True)
        raise
    _drop_old_snapshots(target, keep={copy.name for copy in copies})


def _drop_old_snapshots(target: Path, *, keep: set[str]) -> None:
    pattern = _snapshot_name(target.name)
    for candidate in target.parent.glob(glob_escape(target.name) + ".previous-*"):
        if candidate.name not in keep and pattern.match(candidate.name):
            try:
                candidate.unlink()
            except OSError:
                pass   # held open by something else: the next write tries again


# Automatic checkpoints (BETA-HELPERS): besides the one "previous" save that is replaced on every write, the last few
# versions of a career are kept, so a bad save or a crash never costs more than a short stretch of play. A checkpoint is
# a zip of the previous save, taken at most every CHECKPOINT_MIN_SECONDS of real time
# and only when the game date has moved on since the last one. Their names carry the time and the game date:
# "<save>.json.backup-20261201T101500-2026-12-14.nbagm.zip".
CHECKPOINT_KEEP = 5
CHECKPOINT_MIN_SECONDS = 600
CHECKPOINT_NAME = re.compile(r"^(?P<save>.+)\.backup-(?P<stamp>\d{8}T\d{6})-(?P<date>\d{4}-\d{2}-\d{2}|unknown)\.nbagm\.zip$")


def checkpoint_paths(path: str | Path) -> list[Path]:
    """This save's checkpoint archives, newest first."""
    target = Path(path)
    found = []
    for candidate in target.parent.glob(glob_escape(target.name) + ".backup-*.nbagm.zip"):
        match = CHECKPOINT_NAME.match(candidate.name)
        if match and match.group("save") == target.name and candidate.is_file() and not candidate.is_symlink():
            found.append(candidate)
    return sorted(found, key=lambda item: item.name, reverse=True)


def glob_escape(value: str) -> str:
    return re.sub(r"([\[\]*?])", r"[\1]", value)


def list_checkpoints(path: str | Path) -> list[dict[str, Any]]:
    """Plain rows for the load screen: id (the file name), when it was kept, the game date it holds, and its size."""
    rows = []
    for archive in checkpoint_paths(path):
        match = CHECKPOINT_NAME.match(archive.name)
        stamp = match.group("stamp")
        rows.append({
            "id": archive.name,
            "saved_at": f"{stamp[0:4]}-{stamp[4:6]}-{stamp[6:8]}T{stamp[9:11]}:{stamp[11:13]}:{stamp[13:15]}",
            "game_date": None if match.group("date") == "unknown" else match.group("date"),
            "size": archive.stat().st_size,
        })
    return rows


# Checkpoints still being zipped in the background, by save path.
_PACKING: dict[str, threading.Thread] = {}

# SAVE-WAIT (2026-12-14): a checkpoint that comes due while a sim's result is on its way to the page waits until the
# result has been sent. Zipping a mature save (about 290 MB, in small steps that each take the interpreter's lock
# back) made the page's data, built right after the save, take 5.5 s instead of 3. The zip is made from the copy
# taken at the write, under the same name and time, so what it holds and the 600-second spacing are unchanged; only
# its start moves, by the few seconds the page's data takes.
_HOLD = threading.Condition()
_HOLDS = 0
# A hold never let go (a request that hangs) must not cost the checkpoint: after this long the zip goes ahead.
HOLD_LIMIT_SECONDS = 60.0


@contextmanager
def checkpoints_after():
    """Checkpoints that come due inside this block are zipped once it ends (and every other such block has)."""
    global _HOLDS
    with _HOLD:
        _HOLDS += 1
    try:
        yield
    finally:
        with _HOLD:
            _HOLDS -= 1
            _HOLD.notify_all()


def _checkpoints_held() -> bool:
    with _HOLD:
        return _HOLDS > 0


def _wait_for_release() -> None:
    """Until no block holds checkpoints back, the hold limit passes, or the game is quitting."""
    import time as _time

    deadline = _time.monotonic() + HOLD_LIMIT_SECONDS
    with _HOLD:
        # The main thread stops at quit; a request thread's hold may never be let go then.
        while _HOLDS and _time.monotonic() < deadline and threading.main_thread().is_alive():
            _HOLD.wait(0.25)


def finish_checkpoints() -> None:
    """Wait for checkpoints still being zipped in the background (and for those still held back)."""
    for thread in list(_PACKING.values()):
        thread.join()


def _checkpoint_due(target: Path, game_date: str, now: float) -> bool:
    if str(target) in _PACKING:
        return False
    newest = checkpoint_paths(target)
    if not newest:
        return True
    match = CHECKPOINT_NAME.match(newest[0].name)
    if match.group("date") == game_date:
        return False
    return now - newest[0].stat().st_mtime >= CHECKPOINT_MIN_SECONDS


def keep_checkpoint(target: Path, loaded: dict | None, *, now: float | None = None) -> Path | None:
    """Zip the just-kept previous save into the rotation when one is due; drop all but the newest few.

    Returns the new checkpoint's path. For a large save, or inside ``checkpoints_after``, the file appears after
    this returns."""
    import time as _time

    previous = previous_backup_path(target)
    if not previous.is_file():
        return None
    moment = _time.time() if now is None else now
    game_date = str(((loaded or {}).get("state") or {}).get("current_date") or "unknown")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", game_date):
        game_date = "unknown"
    if not _checkpoint_due(target, game_date, moment):
        return None
    stamp = _time.strftime("%Y%m%dT%H%M%S", _time.localtime(moment))
    checkpoint = target.with_name(f"{target.name}.backup-{stamp}-{game_date}.nbagm.zip")
    # The next write replaces the previous save, so work from a private copy of it (clones again, so instant).
    staged = tempfile.TemporaryDirectory(prefix="nba-checkpoint-")
    try:
        _extract_archive(previous, Path(staged.name), local=True)
        members = {name: Path(staged.name) / name for name in ("save.json", "history.sqlite3")}
        members = {name: member for name, member in members.items() if member.is_file()}
        large = sum(member.stat().st_size for member in members.values()) > BACKGROUND_CHECKPOINT_BYTES
    except BaseException:
        staged.cleanup()
        raise

    def pack() -> None:
        with staged:
            _publish_archive(checkpoint, lambda handle: _zip_members(members, handle, local=True))
            with save_lock(target):
                os.utime(checkpoint, (moment, moment))
                for old in checkpoint_paths(target)[CHECKPOINT_KEEP:]:
                    old.unlink(missing_ok=True)

    held = _checkpoints_held()
    if not large and not held:
        pack()
        return checkpoint

    def pack_in_background() -> None:
        try:
            if held:
                _wait_for_release()
            pack()
        except Exception:
            # The previous save is already in place; a missed checkpoint is tried again after a later write.
            LOG.warning("Could not keep the checkpoint %s", checkpoint.name, exc_info=True)
        finally:
            _PACKING.pop(str(target), None)

    # Not a daemon thread: quitting the game waits the second or so it takes to finish.
    thread = threading.Thread(target=pack_in_background, name="save-checkpoint", daemon=False)
    _PACKING[str(target)] = thread
    thread.start()
    return checkpoint


def pending_restore_path(path: str | Path) -> Path:
    target = Path(path)
    return target.with_name(target.name + ".restore-pending.nbagm.zip")


def atomic_write_bytes(path: Path, data: bytes) -> None:
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp", delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        temporary.replace(path)
        fsync_directory(path.parent)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def atomic_copy_file(path: Path, source: Path) -> None:
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp", delete=False) as handle:
            temporary = Path(handle.name)
            with source.open("rb") as reader:
                shutil.copyfileobj(reader, handle, COPY_CHUNK_BYTES)
            handle.flush()
            os.fsync(handle.fileno())
        temporary.replace(path)
        fsync_directory(path.parent)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def _write_archive(path: Path, output: BinaryIO, *, local: bool = False, restore_snapshot_id: str | None = None) -> None:
    from .history_store import history_sidecar_path
    from .save import load_save

    target = Path(path)
    with save_lock(target), tempfile.TemporaryDirectory(prefix="nba-history-export-") as temporary:
        save = load_save(target)
        members = {"save.json": target}
        if target.stat().st_size > MAX_MANIFEST_BYTES:
            raise SaveRecoveryError("The save manifest exceeds the recovery manifest size limit.")
        if save.get("history_store"):
            database = history_sidecar_path(target, save)
            snapshot = Path(temporary) / "history.sqlite3"
            with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as source:
                with closing(sqlite3.connect(snapshot)) as destination:
                    source.backup(destination)
                    destination.execute("PRAGMA journal_mode=DELETE")
                    # A failed manifest publication may leave invisible future rows.
                    revision = save["history_store"]["revision"]
                    with destination:
                        destination.execute("DELETE FROM history_records WHERE revision > ?", (revision,))
                        if destination.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='history_commits'").fetchone():
                            destination.execute("DELETE FROM history_commits WHERE revision > ?", (revision,))
            # Only the history path differs from the save, and the copy is only serialized: a shallow copy with its
            # own history_store dict gives the same text as the deep copy did (MONTH-SPEED-2).
            checked = {**save, "history_store": {**save["history_store"], "path": snapshot.name}}
            staged_manifest = snapshot.parent / "save.json"
            staged_manifest.write_text(json.dumps(checked), encoding="utf-8")
            load_save(staged_manifest)
            members["history.sqlite3"] = snapshot
        if not local:
            # Finished seasons' archive files travel with a portable export. Local recovery archives leave them out:
            # they are written once and never change, and stay beside the save the backup restores.
            from .season_archive import archive_entries, archive_file_path
            for label, entry in sorted(archive_entries(save).items()):
                source = archive_file_path(target, entry)
                if source is None or not source.is_file():
                    raise SaveRecoveryError(f"The {label} season archive file is missing. Keep the save's files together.")
                members[season_archive_member(label)] = source
        _zip_members(members, output, local=local, restore_snapshot_id=restore_snapshot_id)


def _zip_members(members: dict[str, Path], output: BinaryIO, *, local: bool = False,
                 restore_snapshot_id: str | None = None) -> None:
    expanded_limit = MAX_LOCAL_EXPANDED_BYTES if local else MAX_EXPANDED_BYTES
    archive_limit = MAX_LOCAL_ARCHIVE_BYTES if local else MAX_ARCHIVE_BYTES
    descriptions = {}
    for name, member in members.items():
        with member.open("rb") as reader:
            checksum = hashlib.file_digest(reader, "sha256").hexdigest()
        descriptions[name] = {"sha256": checksum, "size": member.stat().st_size}
    metadata = {
        "format": BACKUP_FORMAT,
        "members": descriptions,
    }
    if restore_snapshot_id is not None:
        metadata["restore_snapshot_id"] = restore_snapshot_id
    encoded = json.dumps(metadata, sort_keys=True).encode("utf-8")
    if sum(row["size"] for row in descriptions.values()) + len(encoded) > expanded_limit:
        kind = "local recovery" if local else "portable export"
        raise SaveRecoveryError(f"This save exceeds the {kind} expanded size limit. Automatic local backups use a separate, larger limit.")
    # Local archives (checkpoints, the one kept during a restore) use fast deflate (level 1): about a third of the
    # default's time for a ~40% larger file. Portable exports keep the default level.
    level = 1 if local else None
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=level) as archive:
        for name, member in members.items():
            archive.write(member, name)
            if output.tell() > archive_limit:
                raise SaveRecoveryError("This backup exceeds its compressed size limit.")
        archive.writestr("backup.json", encoded)
    if output.tell() > archive_limit:
        raise SaveRecoveryError("This backup exceeds its compressed size limit.")


def create_export(path: str | Path, *, _restore_snapshot_id: str | None = None) -> bytes:
    """Bounded portable upload/download; local autosaves never use this buffer."""
    output = io.BytesIO()
    _write_archive(Path(path), output, restore_snapshot_id=_restore_snapshot_id)
    return output.getvalue()


def _publish_archive(archive: Path, write) -> None:
    """``write(handle)`` into a temporary file beside ``archive``, then rename it into place."""
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(dir=archive.parent, prefix=f".{archive.name}.", suffix=".tmp", delete=False) as handle:
            temporary = Path(handle.name)
            write(handle)
            handle.flush()
            os.fsync(handle.fileno())
        temporary.replace(archive)
        fsync_directory(archive.parent)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def _publish_local_archive(target: Path, archive: Path, *, restore_snapshot_id: str | None = None) -> None:
    _publish_archive(archive, lambda handle: _write_archive(target, handle, local=True,
                                                            restore_snapshot_id=restore_snapshot_id))


def preserve_previous_save(path: str | Path, loaded: dict | None = None) -> None:
    """Called under the writer's reentrant lock, before touching either component.

    ``loaded`` is the writer's load_save of the same file under that lock; it is only read here.

    Headless test runs (``NBA_GM_HEADLESS=1``, see ``headless_run``) skip the backup: nobody restores from it."""
    from .save import load_save

    target = Path(path)
    if headless_run():
        return
    if target.exists():
        # Loading checks that the two files belong together, so a broken save never replaces the previous one.
        loaded = loaded if loaded is not None else load_save(target)
        _publish_previous_snapshot(target, loaded)
        try:
            keep_checkpoint(target, loaded)
        except (OSError, SaveRecoveryError):
            # A full disk or a locked file must never stop the save itself; the previous save is already in place.
            pass


def _extract_snapshot(source: Path, directory: Path, record: dict[str, Any]) -> dict[str, Any]:
    """Copy the files a previous-save record names into ``directory``, as an archive's members would be."""
    valid_name = _snapshot_name(source.name.removesuffix(PREVIOUS_SUFFIX))
    members = record.get("members")
    if not isinstance(members, dict) or "save.json" not in members or set(members) - set(SNAPSHOT_SUFFIXES):
        raise SaveRecoveryError("The previous save's record is incomplete.")
    files = {}
    for member, row in members.items():
        name = row.get("file") if isinstance(row, dict) else None
        if not isinstance(name, str) or not valid_name.match(name) or not name.endswith("." + SNAPSHOT_SUFFIXES[member]):
            raise SaveRecoveryError("The previous save's record names an unexpected file.")
        copy = source.parent / name
        if copy.is_symlink() or not copy.is_file() or copy.stat().st_size != row.get("size"):
            raise SaveRecoveryError(f"Part of the previous save ({name}) is missing or damaged.")
        files[member] = copy
    if files["save.json"].stat().st_size > MAX_MANIFEST_BYTES:
        raise SaveRecoveryError("Backup manifest exceeds its size limit.")
    expanded = sum(copy.stat().st_size for copy in files.values())
    if expanded > MAX_LOCAL_EXPANDED_BYTES:
        raise SaveRecoveryError("Backup exceeds the expanded size limit.")
    if expanded * 2 + 16 * 1024 * 1024 > shutil.disk_usage(directory).free:
        raise SaveRecoveryError("Not enough disk space to safely stage and restore this backup.")
    for member, copy in files.items():
        clone_file(copy, directory / member)
    database = directory / "history.sqlite3"
    if database.is_file():
        # Folds a copied write-ahead log into the database, so there is one history file to restore.
        with closing(sqlite3.connect(database, timeout=30.0)) as connection:
            connection.execute("PRAGMA journal_mode=DELETE")
    return record


def _extract_archive(source: Path | BinaryIO, directory: Path, *, local: bool = False) -> dict[str, Any]:
    """Validate inventory first, then hash/extract with bounded buffers and sizes."""
    archive_limit = MAX_LOCAL_ARCHIVE_BYTES if local else MAX_ARCHIVE_BYTES
    expanded_limit = MAX_LOCAL_EXPANDED_BYTES if local else MAX_EXPANDED_BYTES
    if isinstance(source, Path) and (source.is_symlink() or source.stat().st_size > archive_limit):
        raise SaveRecoveryError("The local recovery archive is unsafe or exceeds its size limit.")
    try:
        record = _snapshot_record(source)
        if record is not None:
            # Only the save's own previous-save record may point at files; never an uploaded or copied one.
            if not (local and isinstance(source, Path) and source.name.endswith(PREVIOUS_SUFFIX)):
                raise SaveRecoveryError("This file only points to a previous save on this computer. Choose an exported NBA GM backup.")
            return _extract_snapshot(source, directory, record)
        with zipfile.ZipFile(source) as archive:
            entries = archive.infolist()
            names = [entry.filename for entry in entries]
            allowed = {"backup.json", "save.json", "history.sqlite3"}
            if len(names) != len(set(names)) or not {"backup.json", "save.json"}.issubset(names) or {
                    name for name in set(names) - allowed if not SEASON_ARCHIVE_MEMBER.match(name)}:
                raise SaveRecoveryError("Invalid backup members or unsafe archive paths. Choose an exported NBA GM backup.")
            for entry in entries:
                mode = entry.external_attr >> 16
                if entry.orig_filename != entry.filename or entry.is_dir() or stat.S_ISLNK(mode) or (stat.S_IFMT(mode) not in {0, stat.S_IFREG}) or entry.flag_bits & 1:
                    raise SaveRecoveryError("Backup contains an unsafe or encrypted archive entry.")
                if entry.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED}:
                    raise SaveRecoveryError("Unsupported backup compression.")
            expanded = sum(entry.file_size for entry in entries)
            if expanded > expanded_limit:
                raise SaveRecoveryError("Backup exceeds the expanded size limit.")
            if archive.getinfo("backup.json").file_size > MAX_METADATA_BYTES:
                raise SaveRecoveryError("Backup metadata exceeds its size limit.")
            if archive.getinfo("save.json").file_size > MAX_MANIFEST_BYTES:
                raise SaveRecoveryError("Backup manifest exceeds its size limit.")
            if expanded * 2 + 16 * 1024 * 1024 > shutil.disk_usage(directory).free:
                raise SaveRecoveryError("Not enough disk space to safely stage and restore this backup.")
            metadata = json.loads(archive.read("backup.json"))
            if not isinstance(metadata, dict) or metadata.get("format") != BACKUP_FORMAT:
                raise SaveRecoveryError("Unsupported backup format. Use a compatible NBA GM Sandbox version.")
            descriptions = metadata.get("members")
            if not isinstance(descriptions, dict) or set(descriptions) != set(names) - {"backup.json"}:
                raise SaveRecoveryError("Backup component inventory is incomplete.")
            for name, descriptor in descriptions.items():
                if (not isinstance(descriptor, dict) or type(descriptor.get("size")) is not int
                        or descriptor["size"] != archive.getinfo(name).file_size):
                    raise SaveRecoveryError(f"Backup inventory failed for {name}.")
                checksum, size = hashlib.sha256(), 0
                with archive.open(name) as reader, (directory / name).open("wb") as writer:
                    while chunk := reader.read(COPY_CHUNK_BYTES):
                        size += len(chunk)
                        if size > descriptor["size"]:
                            raise SaveRecoveryError(f"Backup exceeds its declared size for {name}.")
                        checksum.update(chunk)
                        writer.write(chunk)
                if size != descriptor["size"] or checksum.hexdigest() != descriptor.get("sha256"):
                    raise SaveRecoveryError(f"Backup checksum failed for {name}. Choose an intact backup.")
            return metadata
    except SaveRecoveryError:
        raise
    except (ValueError, OSError, RuntimeError, EOFError, zipfile.BadZipFile, NotImplementedError, zlib.error,
            sqlite3.Error) as exc:
        raise SaveRecoveryError(f"Cannot read backup: {exc}. Choose an intact NBA GM backup.") from exc


@contextmanager
def _stage_archive(source: Path | BinaryIO, *, local: bool = False):
    with tempfile.TemporaryDirectory(prefix="nba-restore-check-") as temporary:
        directory = Path(temporary)
        metadata = _extract_archive(source, directory, local=local)
        yield directory, metadata


def finish_pending_restore(path: str | Path) -> bool:
    """Resolve a prior restore under save_lock; return whether it committed.

    Until manifest publication, the previous archive remains the recovery
    source. After publication, the staged outgoing snapshot becomes previous.
    Keep the pending archive through promotion errors, including a failure
    after replacement, so recovery retries finish rather than undo the restore.
    """
    from .save import load_save

    target = Path(path)
    pending = pending_restore_path(target)
    if not pending.is_file():
        return False
    with _stage_archive(pending, local=True) as (_, metadata):
        snapshot_id = metadata.get("restore_snapshot_id")
    if not isinstance(snapshot_id, str) or not snapshot_id:
        raise SaveRecoveryError("The pending restore checkpoint is invalid. Keep the save and recovery files for troubleshooting.")
    # Fail closed if the current pair cannot be validated; retain both archives.
    current = load_save(target)
    committed = current.get("meta", {}).get("save_snapshot_id") == snapshot_id
    if committed:
        atomic_copy_file(previous_backup_path(target), pending)
    # Nothing fallible follows unlink: a failed promotion retains retry intent.
    # Cleanup need not be durable; a leftover intent is safe to resolve again.
    pending.unlink()
    return committed


def restore_export(path: str | Path, archive: bytes, *, replace: bool = False) -> dict[str, Any]:
    if not isinstance(archive, bytes) or len(archive) > MAX_ARCHIVE_BYTES:
        raise SaveRecoveryError("Choose a valid NBA GM backup smaller than 128 MB.")
    with _stage_archive(io.BytesIO(archive)) as (directory, _):
        return _restore_staged(Path(path), directory, replace=replace)


def _restore_staged(target: Path, directory: Path, *, replace: bool) -> dict[str, Any]:
    from .history_store import SaveValidationError, history_sidecar_path
    from .save import load_save

    # Parse and validate in isolation before even creating the destination directory.
    try:
        manifest = json.loads((directory / "save.json").read_text(encoding="utf-8"))
        if not isinstance(manifest, dict):
            raise SaveRecoveryError("Backup save manifest must be a JSON object.")
        store = manifest.get("history_store")
        if bool(store) != (directory / "history.sqlite3").is_file():
            raise SaveRecoveryError("Backup is missing a required history component or contains unexpected history.")
        if store and not isinstance(store, dict):
            raise SaveRecoveryError("Backup history descriptor is invalid.")
        # Validate the original path before replacing it with our fixed staging name.
        if store:
            history_sidecar_path(Path("save.json"), manifest)
        staged = directory / "save.json"
        if store:
            store["path"] = "history.sqlite3"
        staged.write_text(json.dumps(manifest), encoding="utf-8")
        load_save(staged)
    except (SaveRecoveryError, SaveValidationError):
        raise
    except (ValueError, TypeError, OSError, sqlite3.Error) as exc:
        raise SaveRecoveryError(f"Backup validation failed: {exc}") from exc

    target.parent.mkdir(parents=True, exist_ok=True)
    with save_lock(target):
        finish_pending_restore(target)
        manifest.setdefault("meta", {})["save_snapshot_id"] = uuid.uuid4().hex
        if not replace:
            ensure_new_save_path(target)
        elif target.exists():
            try:
                load_save(target)
            except SaveValidationError:
                # Keep unreadable evidence as well as the last good recovery archive.
                damaged = target.with_name(f"{target.name}.unreadable-{uuid.uuid4().hex}.bak")
                atomic_write_bytes(damaged, target.read_bytes())
            else:
                # Do not overwrite the recovery source before the manifest
                # commits. The staged archive is also the durable retry intent.
                _publish_local_archive(target, pending_restore_path(target),
                                       restore_snapshot_id=manifest["meta"]["save_snapshot_id"])
        if store:
            store["path"] = f"{target.stem}.restored-{uuid.uuid4().hex}.history.sqlite3"
            atomic_copy_file(target.parent / store["path"], directory / "history.sqlite3")
        _restore_season_archives(target, directory, manifest)
        # The old manifest and its database are untouched until this single switch.
        atomic_write_bytes(target, (json.dumps(manifest, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8"))
        finish_pending_restore(target)
    return {"status": "restored", "save_path": str(target)}


def _restore_season_archives(target: Path, directory: Path, manifest: dict[str, Any]) -> None:
    """Put an export's season archive files beside the restored save under its name. A local recovery archive
    carries none: the files it references are still beside the save."""
    from .season_archive import archive_entries

    for label, entry in archive_entries(manifest).items():
        staged = directory / season_archive_member(label)
        if not staged.is_file():
            continue
        with staged.open("rb") as reader:
            digest = hashlib.file_digest(reader, "sha256").hexdigest()
        if digest != entry.get("sha256"):
            raise SaveRecoveryError(f"The {label} season archive in this backup does not match its save.")
        entry["file"] = f"{target.stem}.season-{label}.{digest[:12]}.json.gz"
        atomic_copy_file(target.parent / entry["file"], staged)


def recover_previous_save(path: str | Path) -> dict[str, Any]:
    target = Path(path)
    with save_lock(target):
        if finish_pending_restore(target):
            # Manifest publication already completed in the interrupted call.
            return {"status": "restored", "save_path": str(target)}
        backup = previous_backup_path(target)
        if not backup.is_file():
            raise SaveRecoveryError("No previous backup is available. Restore an exported NBA GM backup instead.")
        with _stage_archive(backup, local=True) as (directory, _):
            return _restore_staged(target, directory, replace=True)


def restore_checkpoint(path: str | Path, version: str) -> dict[str, Any]:
    """Roll a career back to one of its kept versions (an id from ``list_checkpoints``). The state it replaces becomes
    the "previous" archive, so the choice can be undone."""
    target = Path(path)
    with save_lock(target):
        archive = next((item for item in checkpoint_paths(target) if item.name == version), None)
        if archive is None:
            raise SaveRecoveryError("That earlier version is no longer available. Refresh the list and choose again.")
        if finish_pending_restore(target):
            return {"status": "restored", "save_path": str(target)}
        with _stage_archive(archive, local=True) as (directory, _):
            return _restore_staged(target, directory, replace=True)


def ensure_new_save_path(path: str | Path) -> None:
    target = Path(path)
    # A manifest lost in an interruption must not cause old history to be adopted.
    if target.exists() or target.is_symlink() or target.with_suffix(".history.sqlite3").exists() or previous_backup_path(target).exists() or bool(checkpoint_paths(target)) or pending_restore_path(target).exists() or any(target.parent.glob(f"{target.stem}.*.history.sqlite3")) or any(target.parent.glob(f"{target.stem}.season-*.json.gz")):
        raise SaveRecoveryError(f"A save or recovery data named '{target.stem}' already exists. Choose a different save name or recover the existing save.")
