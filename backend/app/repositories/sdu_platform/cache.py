"""Bounded process-local cache of normalized data, scoped to the upstream session."""

from collections import OrderedDict
from copy import deepcopy
from hashlib import sha256
from threading import RLock
from time import monotonic
from typing import Any, Callable, Optional

from app.core.execution_budget import ExecutionDeadlineExceeded, remaining_seconds


class SessionDataCache:
    def __init__(self, max_entries: int = 128, clock: Callable[[], float] = monotonic):
        self._entries: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._lock = RLock()
        self._loads = [RLock() for _ in range(16)]
        self._max_entries = max_entries
        self._clock = clock

    def peek(self, scope: str, resource: str) -> Any:
        """The live entry, or ``None``; never loads and never extends the entry's life."""

        key = sha256(f"{scope}\0{resource}".encode()).hexdigest()
        with self._lock:
            hit = self._entries.get(key)
            if hit is None or hit[0] <= self._clock():
                return None
            return deepcopy(hit[1])

    def read(
        self,
        scope: str,
        resource: str,
        ttl: int,
        load: Callable[[], Any],
        validate_hit: Optional[Callable[[], None]] = None,
        refresh: bool = False,
    ) -> Any:
        if ttl <= 0:
            return load()
        key = sha256(f"{scope}\0{resource}".encode()).hexdigest()
        lock = self._loads[int(key[:8], 16) % len(self._loads)]
        remaining = remaining_seconds()
        if not lock.acquire(timeout=remaining if remaining is not None else -1):
            raise ExecutionDeadlineExceeded()
        try:
            remaining_seconds()
            with self._lock:
                now = self._clock()
                for expired in [k for k, (end, _) in self._entries.items() if end <= now]:
                    del self._entries[expired]
                hit = None if refresh else self._entries.get(key)
                if hit is not None:
                    self._entries.move_to_end(key)
            if hit is not None:
                if validate_hit is not None:
                    validate_hit()
                return deepcopy(hit[1])
            value = load()
            with self._lock:
                self._entries[key] = (self._clock() + ttl, deepcopy(value))
                while len(self._entries) > self._max_entries:
                    self._entries.popitem(last=False)
            return value
        finally:
            lock.release()


session_data_cache = SessionDataCache()
