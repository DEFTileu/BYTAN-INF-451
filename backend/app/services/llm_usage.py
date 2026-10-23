"""In-process guard around every paid model call: rate, concurrency and a budget ceiling.

State lives in this worker's memory, so each limit applies per API worker; a multi-worker
deployment divides the effective ceiling by nothing and multiplies it by the worker count. Move the
counters to a shared store before relying on an exact global number.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque
from contextlib import contextmanager
from functools import lru_cache
from typing import Any, Callable, Deque, Dict, Iterator

from app.core.config import get_settings
from app.core.errors import AssistantBudgetExhaustedError, AssistantRateLimitedError


class LlmUsageGuard:
    def __init__(
        self,
        *,
        account_rate: int = 0,
        ip_rate: int = 0,
        rate_window: int = 60,
        account_concurrent: int = 0,
        budget_calls: int = 0,
        budget_window: int = 86400,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._account_rate, self._ip_rate = account_rate, ip_rate
        self._rate_window = rate_window
        self._account_concurrent = account_concurrent
        self._budget_calls, self._budget_window = budget_calls, budget_window
        self._clock = clock
        self._lock = threading.Lock()
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._budget: Deque[float] = deque()
        self._inflight: Dict[str, int] = defaultdict(int)

    def _trim(self, hits: Deque[float], window: int, now: float) -> None:
        while hits and now - hits[0] >= window:
            hits.popleft()

    def _check_rate(self, key: str, limit: int, now: float) -> None:
        hits = self._hits.get(key)
        if hits is None:
            return
        self._trim(hits, self._rate_window, now)
        if not hits:
            del self._hits[key]
            return
        if limit and len(hits) >= limit:
            retry = max(1, int(self._rate_window - (now - hits[0])) + 1)
            raise AssistantRateLimitedError(
                "Too many assistant requests. Try again shortly.", retry_after=retry
            )

    @contextmanager
    def lease(self, account_id: str, ip: str) -> Iterator[None]:
        with self._lock:
            now = self._clock()
            if len(self._hits) > 1024:
                for key in list(self._hits):
                    self._trim(self._hits[key], self._rate_window, now)
                    if not self._hits[key]:
                        del self._hits[key]
            if self._budget_calls:
                self._trim(self._budget, self._budget_window, now)
                if len(self._budget) >= self._budget_calls:
                    raise AssistantBudgetExhaustedError(
                        "The assistant's model budget is used up. Guided tools still work."
                    )
            self._check_rate(f"a:{account_id}", self._account_rate, now)
            self._check_rate(f"i:{ip}", self._ip_rate, now)
            if (
                self._account_concurrent
                and self._inflight.get(account_id, 0) >= self._account_concurrent
            ):
                raise AssistantRateLimitedError(
                    "An assistant request is already running. Wait for it to finish.",
                    retry_after=1,
                )
            if self._account_rate:
                self._hits[f"a:{account_id}"].append(now)
            if self._ip_rate:
                self._hits[f"i:{ip}"].append(now)
            if self._budget_calls:
                self._budget.append(now)
            self._inflight[account_id] += 1
        try:
            yield
        finally:
            with self._lock:
                self._inflight[account_id] -= 1
                if self._inflight[account_id] <= 0:
                    del self._inflight[account_id]


class GuardedExtractor:
    def __init__(self, inner: Any, guard: LlmUsageGuard, account_id: str, ip: str) -> None:
        self._inner, self._guard, self._account_id, self._ip = inner, guard, account_id, ip

    def extract(self, message: str):
        with self._guard.lease(self._account_id, self._ip):
            return self._inner.extract(message)


class GuardedProvider:
    def __init__(self, inner: Any, guard: LlmUsageGuard, account_id: str, ip: str) -> None:
        self._inner, self._guard, self._account_id, self._ip = inner, guard, account_id, ip
        self.name = inner.name

    def complete(self, call):
        with self._guard.lease(self._account_id, self._ip):
            return self._inner.complete(call)


@lru_cache(maxsize=1)
def get_llm_usage_guard() -> LlmUsageGuard:
    s = get_settings()
    return LlmUsageGuard(
        account_rate=s.bytan_llm_account_rate_limit,
        ip_rate=s.bytan_llm_ip_rate_limit,
        rate_window=s.bytan_llm_rate_window_seconds,
        account_concurrent=s.bytan_llm_account_max_concurrent,
        budget_calls=s.bytan_llm_budget_calls,
        budget_window=s.bytan_llm_budget_window_seconds,
    )
