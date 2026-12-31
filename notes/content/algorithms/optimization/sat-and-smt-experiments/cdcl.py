"""A small conflict-driven clause learning (CDCL) SAT solver.

A literal is a nonzero integer: 3 is the variable x3, -3 its negation. A clause
is a list of literals, and a formula a list of clauses that must all hold.
Standard library only. check.py tests it, and measure.py makes the numbers.
"""

import heapq


class Solver:
    def __init__(self, nvars, clauses, order=None, restarts=True, on_event=None):
        self.n = nvars
        self.value = [None] * (nvars + 1)  # True, False or None
        self.level = [0] * (nvars + 1)
        self.reason = [None] * (nvars + 1)  # the clause that forced the variable
        self.trail = []  # literals in the order in which they became true
        self.starts = []  # where in the trail each decision level begins
        self.done = 0  # the trail up to here has been propagated
        self.watch = {l: [] for v in range(1, nvars + 1) for l in (v, -v)}
        self.activity = [0.0] * (nvars + 1)
        self.bump = 1.0
        self.phase = [False] * (nvars + 1)
        self.order = order  # a fixed order of decisions, for a trace
        self.heap = [(0.0, v) for v in range(1, nvars + 1)]
        self.restarts = restarts
        self.on_event = on_event or (lambda *event: None)
        self.learned = []
        self.decisions = self.conflicts = self.propagations = 0
        self.ok = True
        for clause in clauses:
            clause = list(dict.fromkeys(clause))
            if not any(-l in clause for l in clause):
                self.ok = self.ok and self.add(clause)

    def true(self, l):
        v = self.value[abs(l)]
        return None if v is None else v == (l > 0)

    def add(self, clause):
        """Attach a clause. One with a single literal is a fact at level 0."""
        if len(clause) > 1:
            self.watch[clause[0]].append(clause)
            self.watch[clause[1]].append(clause)
            return True
        if not clause or self.true(clause[0]) is False:
            return False
        if self.true(clause[0]) is None:
            self.assign(clause[0], clause)
        return True

    def assign(self, l, reason):
        v = abs(l)
        self.value[v] = l > 0
        self.level[v] = len(self.starts)
        self.reason[v] = reason
        self.trail.append(l)
        self.on_event("decide" if reason is None else "force", l, reason, self.level[v])

    def propagate(self):
        """Unit propagation. Returns a clause whose literals are all false, or None."""
        while self.done < len(self.trail):
            false = -self.trail[self.done]
            self.done += 1
            self.propagations += 1
            kept, watching = [], self.watch[false]
            for i, c in enumerate(watching):
                if c[0] == false:
                    c[0], c[1] = c[1], c[0]
                if self.true(c[0]):
                    kept.append(c)
                    continue
                for k in range(2, len(c)):
                    if self.true(c[k]) is not False:  # watch this literal instead
                        c[1], c[k] = c[k], c[1]
                        self.watch[c[1]].append(c)
                        break
                else:
                    kept.append(c)
                    if self.true(c[0]) is False:
                        self.watch[false] = kept + watching[i + 1 :]
                        return c
                    self.assign(c[0], c)
            self.watch[false] = kept
        return None

    def analyze(self, conflict):
        """Resolve the conflict with the reasons of its literals, newest first,
        until one literal of the current level is left. Returns the learned
        clause, that literal first, and the level to go back to."""
        now, clause, steps = len(self.starts), set(conflict), [list(conflict)]
        for l in reversed(self.trail):
            here = [x for x in clause if self.level[abs(x)] == now]
            if len(here) == 1:
                break
            if -l in clause:
                clause = (clause | set(self.reason[abs(l)])) - {l, -l}
                steps.append((l, self.reason[abs(l)]))
        clause = {x for x in clause if self.level[abs(x)] > 0}
        for step in steps[1:]:
            self.touch(abs(step[0]))
        for x in clause:
            self.touch(abs(x))
        self.bump /= 0.95
        rest = sorted((x for x in clause if x != here[0]), key=lambda x: -self.level[abs(x)])
        back = self.level[abs(rest[0])] if rest else 0
        return [here[0]] + rest, back, steps

    def touch(self, v):
        self.activity[v] += self.bump
        if self.activity[v] > 1e100:
            self.activity = [a * 1e-100 for a in self.activity]
            self.bump *= 1e-100
            self.heap = [(-self.activity[u], u) for u in range(1, self.n + 1) if self.value[u] is None]
            heapq.heapify(self.heap)
        heapq.heappush(self.heap, (-self.activity[v], v))

    def cancel(self, level):
        if len(self.starts) <= level:
            return
        cut = self.starts[level]
        for l in self.trail[cut:]:
            v = abs(l)
            self.phase[v] = l > 0
            self.value[v] = self.reason[v] = None
            heapq.heappush(self.heap, (-self.activity[v], v))
        del self.trail[cut:], self.starts[level:]
        self.done = cut

    def choose(self):
        if self.order:
            return next((l for l in self.order if self.value[abs(l)] is None), None)
        while self.heap:
            a, v = heapq.heappop(self.heap)
            if self.value[v] is None and -a == self.activity[v]:
                return v if self.phase[v] else -v
        return None

    def solve(self, budget=None):
        """True with the answer in .value, False, or None after `budget` conflicts."""
        if not self.ok:
            return False
        turn, left = 1, 64
        while True:
            conflict = self.propagate()
            if conflict:
                self.conflicts += 1
                self.on_event("conflict", conflict, None, len(self.starts))
                if not self.starts:
                    self.learned.append([])
                    return False
                clause, back, steps = self.analyze(conflict)
                self.on_event("learn", clause, steps, back)
                self.cancel(back)
                self.learned.append(list(clause))
                if len(clause) > 1:
                    self.add(clause)
                self.assign(clause[0], clause)
                left -= 1
                if budget and self.conflicts >= budget:
                    return None
            elif self.restarts and left <= 0:
                turn, left = turn + 1, 64 * luby(turn + 1)
                self.cancel(0)
            else:
                l = self.choose()
                if l is None:
                    return True
                self.decisions += 1
                self.starts.append(len(self.trail))
                self.assign(l, None)


def luby(i):
    """1 1 2 1 1 2 4 1 1 2 1 1 2 4 8 ...: how long to run before each restart."""
    k = i.bit_length()
    return 1 << (k - 1) if i == (1 << k) - 1 else luby(i - (1 << (k - 1)) + 1)
