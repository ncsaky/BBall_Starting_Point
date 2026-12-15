"""Make a test copy of a save that shares no file with the original (SAVE-COPY-1215).

A save is a manifest (``<name>.json``) plus side files it names: the history database
(``history_store.path``), finished seasons' archive files (``season_archive.seasons.*.file``) and the outlook cache
beside it. A plain ``cp`` of the manifest keeps the original's history name, so every write to the copy lands in the
original's history database (this happened on Dec 15 with a copy of ``was_sep01.json``).

``copy_save`` gives the copy its own history database and its own season files under the copy's name, and points the
copy's manifest at them. It never writes to the original or its folder: files are read, or cloned (copy-on-write on a
Mac, so a 300 MB history costs no room until one side changes). It refuses a destination that already has save files.
``component_paths`` lists every file a save reads or writes, so a caller (and the regression test) can check that the
two sets do not meet.
"""
from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import closing
from pathlib import Path
from typing import Any

from .history_store import history_sidecar_path
from .save_recovery import atomic_write_bytes, clone_file, ensure_new_save_path
from .season_archive import archive_entries, archive_file_path

OUTLOOK_SUFFIX = ".outlook"


class SaveCopyError(RuntimeError):
    pass


def _manifest(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise SaveCopyError(f"Cannot read {path.name}: {exc}") from exc
    if not isinstance(data, dict):
        raise SaveCopyError(f"{path.name} is not a save manifest.")
    return data


def _outlook_path(save_path: Path) -> Path:
    return save_path.with_name(save_path.name.removesuffix(".json") + OUTLOOK_SUFFIX)


def component_paths(save_path: str | Path, save: dict[str, Any] | None = None) -> dict[str, Path]:
    """Every file the save at ``save_path`` uses, resolved: the manifest, its history database (and the database's
    journal files), its season archive files and its outlook cache. Missing files are listed too: they are where the
    game would write."""
    path = Path(save_path).resolve()
    save = _manifest(path) if save is None else save
    out = {"manifest": path, "outlook": _outlook_path(path)}
    if save.get("history_store"):
        database = history_sidecar_path(path, save).resolve()
        out.update({"history": database, "history-wal": Path(f"{database}-wal"), "history-shm": Path(f"{database}-shm")})
    for label, entry in archive_entries(save).items():
        found = archive_file_path(path, entry)
        if found is not None:
            out[f"season-{label}"] = found.resolve()
    return out


def _copy_history(source_db: Path, target_db: Path, revision: int) -> None:
    """The history as the manifest's revision sees it. With no open write-ahead log the file is cloned byte for byte
    without opening the original; with one (a running server holds it), SQLite's backup reads a consistent snapshot
    through a read-only connection, as the game's own export does."""
    wal = Path(f"{source_db}-wal")
    if not wal.exists() or wal.stat().st_size == 0:
        clone_file(source_db, target_db)
    else:
        with closing(sqlite3.connect(f"{source_db.as_uri()}?mode=ro", uri=True, timeout=30.0)) as source, \
                closing(sqlite3.connect(target_db)) as destination:
            source.backup(destination)
    with closing(sqlite3.connect(target_db)) as destination:
        destination.execute("PRAGMA journal_mode=DELETE")
        with destination:
            # A write that failed before its manifest was published can leave rows the manifest does not see.
            destination.execute("DELETE FROM history_records WHERE revision > ?", (revision,))
            if destination.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='history_commits'").fetchone():
                destination.execute("DELETE FROM history_commits WHERE revision > ?", (revision,))


def copy_save(source: str | Path, destination: str | Path) -> dict[str, Any]:
    """Copy the save at ``source`` to ``destination`` (a new ``.json`` path, in the same folder under another name or
    in another folder under any name). Returns the destination's component paths. Raises SaveCopyError, leaving
    nothing behind, if the original changed during the copy or the two would share a file."""
    src = Path(source).resolve()
    dst = Path(destination).resolve()
    if dst.suffix != ".json" or src.suffix != ".json":
        raise SaveCopyError("Both paths must be .json save manifests.")
    if dst == src:
        raise SaveCopyError("The copy needs its own path.")
    before = src.read_bytes()
    save = json.loads(before)
    if not isinstance(save, dict):
        raise SaveCopyError(f"{src.name} is not a save manifest.")
    dst.parent.mkdir(parents=True, exist_ok=True)
    ensure_new_save_path(dst)
    if any(p.exists() for key, p in component_paths(dst, {}).items() if key != "manifest"):
        raise SaveCopyError(f"Files for '{dst.stem}' already exist in {dst.parent}. Choose another name.")

    written: list[Path] = []
    try:
        store = save.get("history_store")
        if store:
            source_db = history_sidecar_path(src, save).resolve()
            if not source_db.is_file():
                raise SaveCopyError(f"{src.name} names a history file that is missing: {source_db.name}")
            name = f"{dst.stem}.history.sqlite3"
            written.append(dst.parent / name)   # first, so a failed copy is cleaned up (and can't block the name)
            _copy_history(source_db, dst.parent / name, int(store.get("revision") or 0))
            save["history_store"] = {**store, "path": name}
        for label, entry in archive_entries(save).items():
            found = archive_file_path(src, entry)
            if found is None or not found.is_file():
                raise SaveCopyError(f"{src.name}'s {label} season archive file is missing.")
            digest = str(entry.get("sha256") or "")[:12] or found.name.split(".")[-3]
            name = f"{dst.stem}.season-{label}.{digest}.json.gz"
            clone_file(found, dst.parent / name)
            written.append(dst.parent / name)
            entry["file"] = name
        outlook = _outlook_path(src)
        if outlook.is_file():
            clone_file(outlook, _outlook_path(dst))
            written.append(_outlook_path(dst))
        if src.read_bytes() != before:
            raise SaveCopyError(f"{src.name} changed during the copy (a server is writing it). Try again when it is idle.")
        save.setdefault("meta", {})["save_snapshot_id"] = uuid.uuid4().hex
        atomic_write_bytes(dst, (json.dumps(save, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n").encode("utf-8"))
        written.append(dst)
        mine, theirs = component_paths(dst), component_paths(src)
        shared = set(mine.values()) & set(theirs.values())
        if shared:
            raise SaveCopyError(f"The copy would share {sorted(p.name for p in shared)} with the original.")
        outside = [p for p in mine.values() if p.parent != dst.parent]
        if outside:
            raise SaveCopyError(f"The copy would use files outside its folder: {sorted(map(str, outside))}")
        return mine
    except BaseException:
        for path in written:
            path.unlink(missing_ok=True)
        raise


def main(argv: list[str] | None = None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description="Copy a save for testing; the copy shares no file with the original.")
    parser.add_argument("source", help="the save to copy (.json)")
    parser.add_argument("destination", help="the new save path (.json); a folder keeps the original's file name")
    args = parser.parse_args(argv)
    destination = Path(args.destination)
    if destination.is_dir() or not destination.suffix:
        destination = destination / Path(args.source).name
    try:
        paths = copy_save(args.source, destination)
    except (SaveCopyError, OSError, ValueError) as exc:
        print(f"Not copied: {exc}")
        return 1
    print(f"Copied to {paths['manifest']}")
    for key, path in paths.items():
        if key != "manifest" and path.exists():
            print(f"  {key}: {path.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
