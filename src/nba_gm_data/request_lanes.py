"""Two lanes for the game server's requests (PASS1-1213, the Dec 13 playtest: "waiting to find out whether a click
registered").

The server answers every request in one Python process, which does one thing at a time at full speed. After a sim
day the page asked for about a dozen things at once (storylines, the draft board, the executives, the roster room,
team identity, the player finder ...), most of them for parts of Home the user was not looking at, and a player card
clicked in that moment waited behind all of them (5.9 s measured on a three-season career, against 0.4 s alone).

The page now marks such refreshes as background (header ``X-NBA-GM-Lane: background``). Anything else, above all
what a click asked for, is the user's lane and starts at once. A background request waits while any user request
(or a sim the user started) is running, and only one background request runs at a time, so a click competes with at
most one of them. Nothing is refused or dropped: a background request that has waited ``MAX_WAIT`` seconds runs anyway.
"""

from __future__ import annotations

import threading
import time
from contextlib import contextmanager
from typing import Iterator

BACKGROUND = "background"
USER = "user"
# A background request never waits longer than this (a stuck user request must not starve the page's refreshes).
MAX_WAIT = 20.0
BACKGROUND_AT_ONCE = 1


def lane_from_header(value: str | None) -> str:
    return BACKGROUND if str(value or "").strip().lower() == BACKGROUND else USER


class RequestLanes:
    def __init__(self, *, max_wait: float = MAX_WAIT, background_at_once: int = BACKGROUND_AT_ONCE) -> None:
        self._changed = threading.Condition()
        self._user = 0
        self._background = 0
        self.max_wait = max_wait
        self.background_at_once = max(1, int(background_at_once))

    @property
    def user_running(self) -> int:
        with self._changed:
            return self._user

    @property
    def background_running(self) -> int:
        with self._changed:
            return self._background

    @contextmanager
    def enter(self, lane: str) -> Iterator[float]:
        """Hold a place in ``lane`` for the request's whole run; yields the seconds it waited to start."""
        if lane != BACKGROUND:
            with self._changed:
                self._user += 1
            try:
                yield 0.0
            finally:
                with self._changed:
                    self._user -= 1
                    self._changed.notify_all()
            return
        started = time.monotonic()
        deadline = started + self.max_wait
        with self._changed:
            while (self._user > 0 or self._background >= self.background_at_once) and time.monotonic() < deadline:
                self._changed.wait(timeout=min(0.25, max(0.0, deadline - time.monotonic())))
            self._background += 1
        try:
            yield time.monotonic() - started
        finally:
            with self._changed:
                self._background -= 1
                self._changed.notify_all()
