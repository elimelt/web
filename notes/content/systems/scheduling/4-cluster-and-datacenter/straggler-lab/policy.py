"""Speculation policies for a MapReduce-style master, free of I/O.

The real cluster (cluster.py) and the discrete-event simulator (sim.py) both
drive this module, so the policies compared on loopback processes are the same
code that produces the reference outputs for the in-page figure's tests.

Policies, each consulted only when a slot is free and the job has no pending
(never-started) tasks, as in Hadoop's FIFO scheduler:

  none    never launch a second attempt.
  backup  Dean and Ghemawat (2004): near the end of the job, back up every
          remaining in-progress task (oldest first), one backup per task.
  late    Zaharia et al. (2008): rank running tasks by estimated time left,
          (1 - progress) / progress_rate; back up the highest-ranked task whose
          progress rate is below the 25th percentile of the job's rates; never
          place a backup on a node whose mean rate is below the 25th percentile
          of node rates; at most SpeculativeCap = 10% of slots in backups.
  hedge   back up a task once it has run longer than the 95th percentile of
          the job's finished task durations (oldest first), the batch analogue
          of a hedged request; needs 10 finished tasks first.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

POLICIES = ("none", "backup", "late", "hedge")


@dataclass(eq=False)
class Attempt:
    task: "Task"
    worker: int
    start: float
    spec: bool
    done: float = 0.0  # units completed at the last report
    report_t: float = 0.0  # time of the last report
    end: float | None = None  # set when it finishes or is killed
    won: bool = False

    def progress(self) -> float:
        return min(1.0, self.done / self.task.units)

    def rate(self) -> float:
        """Progress score per second, from the last report."""
        el = self.report_t - self.start
        return self.progress() / el if el > 0 else math.inf


@dataclass(eq=False)
class Task:
    tid: int
    units: float
    attempts: list[Attempt] = field(default_factory=list)
    finished: float | None = None
    first_start: float | None = None

    def alive(self) -> list[Attempt]:
        return [a for a in self.attempts if a.end is None]


@dataclass(eq=False)
class Job:
    jid: int
    arrival: float
    tasks: list[Task]
    pending: list[Task] = field(default_factory=list)
    finished: float | None = None

    def __post_init__(self):
        self.pending = list(self.tasks)


def percentile(xs: list[float], q: float) -> float:
    """Linear-interpolation percentile (numpy's default), q in [0, 1]."""
    s = sorted(xs)
    if not s:
        return math.nan
    pos = q * (len(s) - 1)
    lo = math.floor(pos)
    hi = min(lo + 1, len(s) - 1)
    return s[lo] + (s[hi] - s[lo]) * (pos - lo)


class Speculator:
    def __init__(self, policy: str, slots: int, min_age: float = 0.05,
                 late_cap: float = 0.10, late_pct: float = 0.25,
                 hedge_pct: float = 0.95, hedge_min_done: int = 10):
        assert policy in POLICIES
        self.policy = policy
        self.slots = slots
        self.min_age = min_age
        self.cap = max(1, int(late_cap * slots))
        self.late_pct = late_pct
        self.hedge_pct = hedge_pct
        self.hedge_min_done = hedge_min_done
        # Every attempt ever started, for node rates and the speculative cap.
        self.history: list[Attempt] = []

    # -- helpers ---------------------------------------------------------
    def _attempt_rate(self, a: Attempt, now: float) -> float:
        if a.end is not None and a.won:
            return 1.0 / (a.end - a.start)
        return a.rate()

    def node_rates(self, now: float) -> dict[int, float]:
        # Node rates change only as reports arrive (every 20 ms on the cluster),
        # so they are recomputed at most once per 20 ms of `now`.
        last = getattr(self, "_nr_now", None)
        if last is not None and 0 <= now - last < 0.02:
            return self._nr
        per: dict[int, list[float]] = {}
        for a in self.history:
            if a.end is not None and not a.won:
                continue  # killed attempts say little about the node
            r = self._attempt_rate(a, now)
            if math.isfinite(r):
                per.setdefault(a.worker, []).append(r)
        self._nr_now, self._nr = now, {w: sum(rs) / len(rs) for w, rs in per.items()}
        return self._nr

    # -- the decision ----------------------------------------------------
    def pick(self, job: Job, worker: int, now: float) -> Task | None:
        """A task of `job` to back up on `worker`, or None."""
        if self.policy == "none" or job.pending:
            return None
        cands = [t for t in job.tasks if t.finished is None and len(t.alive()) == 1
                 and t.alive()[0].worker != worker]
        if not cands:
            return None
        if self.policy == "backup":
            return min(cands, key=lambda t: (t.alive()[0].start, t.tid))
        if self.policy == "hedge":
            durs = [t.finished - t.first_start for t in job.tasks if t.finished is not None]
            if len(durs) < self.hedge_min_done:
                return None
            thr = percentile(durs, self.hedge_pct)
            old = [t for t in cands if now - t.alive()[0].start > thr]
            return min(old, key=lambda t: (t.alive()[0].start, t.tid)) if old else None
        # LATE
        if sum(1 for a in self.history if a.spec and a.end is None) >= self.cap:
            return None
        nodes = self.node_rates(now)
        if worker in nodes and len(nodes) >= 2:
            if nodes[worker] < percentile(list(nodes.values()), self.late_pct):
                return None
        rates = []
        for t in job.tasks:
            for a in t.attempts:
                if a.end is not None and not a.won:
                    continue
                r = self._attempt_rate(a, now)
                if math.isfinite(r):
                    rates.append(r)
        if not rates:
            return None
        slow = percentile(rates, self.late_pct)
        best, best_left = None, -1.0
        for t in cands:
            a = t.alive()[0]
            if now - a.start < self.min_age:
                continue
            r = a.rate()
            if not (r < slow):
                continue
            left = (1 - a.progress()) / r if r > 0 else math.inf
            if left > best_left:
                best, best_left = t, left
        return best

    def record(self, a: Attempt) -> None:
        self.history.append(a)
