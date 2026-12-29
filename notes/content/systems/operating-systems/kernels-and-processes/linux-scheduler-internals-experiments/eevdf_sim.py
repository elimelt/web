"""Reference simulator of the Linux 6.18 EEVDF pick rules on one CPU.

Written independently of the figure's TypeScript model and used to check it.
Times are in microseconds. Follows kernel/sched/fair.c v6.18 with the default
features: PLACE_LAG, PLACE_DEADLINE_INITIAL, RUN_TO_PARITY, PREEMPT_SHORT,
DELAY_DEQUEUE, DELAY_ZERO, WAKEUP_PREEMPTION; HRTICK off. One cfs_rq, no
group scheduling, no load balancing, no wakeup or switch overhead.

Sim.polls, set on the class before use: a periodic task reads its own CPU
clock all the time, as the probe in schedlab.c does. Each read makes the kernel
account for the task (task_sched_runtime), so it notices the end of its request
at once instead of at the next tick.

Task spec (dict):
  name, nice, slice (us, 0 = default), and either
  kind="hog" (runnable from t=0 forever) or
  kind="periodic" with wakes=[t0, t1, ...] (activation release times) and work (us of CPU each).
"""
import json
import sys

WEIGHTS = [88761, 71755, 56483, 46273, 36291, 29154, 23254, 18705, 14949, 11916,
           9548, 7620, 6100, 4904, 3906, 3121, 2501, 1991, 1586, 1277,
           1024, 820, 655, 526, 423, 335, 272, 215, 172, 137,
           110, 87, 70, 56, 45, 36, 29, 23, 18, 15]
TICK = 4000.0
BASE_SLICE = 2100.0


class Ent:
    def __init__(self, i, spec):
        self.i = i
        self.w = WEIGHTS[spec["nice"] + 20]
        self.slice = float(spec.get("slice") or BASE_SLICE)
        self.kind = spec["kind"]
        self.wakes = list(spec.get("wakes", []))
        self.work = float(spec.get("work", 0))
        self.v = 0.0
        self.deadline = 0.0
        self.vlag = 0.0
        self.vprot = 0.0
        self.on_rq = False
        self.delayed = False
        self.seq = 0
        self.remaining = 0.0
        self.next_act = 0  # index of the next activation
        self.pending = None  # release time of the activation being served
        self.lat = []
        self.released = 0.0
        self.fin = []  # from release to the end of the work

    def vd(self, d):  # calc_delta_fair
        return d * 1024.0 / self.w


class Sim:
    polls = False

    def __init__(self, specs, horizon, tick0=0.0):
        self.e = [Ent(i, s) for i, s in enumerate(specs)]
        self.horizon = horizon
        self.tick0 = tick0
        self.tree = []
        self.curr = None
        self.need = False
        self.t = 0.0
        self.tlast = 0.0
        self.base = 0.0
        self.seqc = 0
        self.runs = []  # [i, start, end]
        self.snaps = []

    # -- runqueue helpers
    def members(self):
        m = list(self.tree)
        if self.curr is not None and self.curr.on_rq:
            m.append(self.curr)
        return m

    def nr_queued(self):
        return len(self.members())

    def sums(self):
        avg = 0.0
        load = 0
        for x in self.members():
            avg += (x.v - self.base) * x.w
            load += x.w
        return avg, load

    def V(self):
        avg, load = self.sums()
        return self.base + (avg / load if load else 0.0)

    def eligible_v(self, v):
        avg, load = self.sums()
        return avg >= (v - self.base) * load

    def upd_min(self):
        cand = [x.v for x in self.members()]
        if cand:
            self.base = max(self.base, min(cand))

    def insert(self, x):
        self.seqc += 1
        x.seq = self.seqc
        self.tree.append(x)

    def ordered(self):
        return sorted(self.tree, key=lambda x: (x.deadline, x.seq))

    def min_slice_tree(self):
        return min([x.slice for x in self.tree], default=float("inf"))

    # -- kernel functions
    def update_curr(self):
        c = self.curr
        d = self.t - self.tlast
        self.tlast = self.t
        if c is None or d <= 0:
            return
        if self.runs and self.runs[-1][0] == c.i and self.runs[-1][2] == self.t - d:
            self.runs[-1][2] = self.t
        else:
            self.runs.append([c.i, self.t - d, self.t])
        c.v += c.vd(d)
        if c.kind == "periodic":
            c.remaining -= d
        resched = False
        if c.v >= c.deadline:
            c.deadline = c.v + c.vd(c.slice)
            resched = True
        self.upd_min()
        if self.nr_queued() == 1:
            return
        if resched or not (c.vprot - c.v > 0):
            self.need = True

    def update_lag(self, x):
        # 6.18.y stable (and 6.19+): limit = max slice on the queue + TICK
        sl = [m.slice for m in self.tree]
        if self.curr is not None and self.curr.on_rq:
            sl.append(self.curr.slice)
        lim = x.vd(max(sl, default=x.slice) + TICK)
        self.vl = self.V() - x.v
        x.vlag = max(-lim, min(lim, self.vl))

    def place(self, x, initial):
        V = self.V()
        lag = 0.0
        if self.nr_queued() and x.vlag:
            load = sum(m.w for m in self.members())
            lag = x.vlag * (load + x.w) / load
        x.v = V - lag
        vs = x.vd(x.slice)
        if initial:
            vs /= 2
        x.deadline = x.v + vs

    def pick(self, protect):
        n = self.nr_queued()
        if n == 0:
            return None
        if n == 1:
            if self.curr is not None and self.curr.on_rq:
                return self.curr
            return self.ordered()[0]
        c = self.curr
        if c is not None and (not c.on_rq or not self.eligible_v(c.v)):
            c = None
        if c is not None and protect and c.vprot - c.v > 0:
            return c
        best = None
        for x in self.ordered():
            if self.eligible_v(x.v):
                best = x
                break
        if best is None or (c is not None and c.deadline < best.deadline):
            best = c
        return best

    def set_next(self, x):
        self.tree.remove(x)
        s = min(self.min_slice_tree(), x.slice)
        x.vprot = x.deadline
        if s != x.slice:
            x.vprot = min(x.vprot, x.v + x.vd(s))
        self.curr = x
        if x.pending is not None:
            x.lat.append(self.t - x.pending)
            x.pending = None

    def schedule(self):
        while True:
            x = self.pick(True)
            if x is None:
                self.curr = None
                self.need = False
                return
            if x.delayed:
                self.update_lag(x)
                self.tree.remove(x)
                x.on_rq = False
                x.delayed = False
                if x.vlag > 0:
                    x.vlag = 0.0
                self.upd_min()
                continue
            if x is self.curr:
                self.need = False
                return
            if self.curr is not None and self.curr.on_rq:
                self.insert(self.curr)
            self.curr = None
            self.set_next(x)
            self.need = False
            return

    def wake(self, x, release):
        self.update_curr()
        x.remaining = x.work
        x.pending = x.released = release
        if x.delayed:
            self.update_lag(x)
            if x.vlag > 0:
                self.tree.remove(x)
                x.vlag = 0.0
                self.place(x, False)
                self.insert(x)
            x.delayed = False
        else:
            self.place(x, False)
            x.on_rq = True
            self.insert(x)
        self.upd_min()
        c = self.curr
        if c is None:
            self.schedule()
            return
        if self.need:
            return
        self.update_curr()
        short = x.slice < c.slice
        if self.pick(not short) is x:
            if short and c.vprot - c.v > 0:
                c.vprot = c.v
            self.need = True
        elif short:
            ms = min(c.slice, self.min_slice_tree())
            c.vprot = min(c.vprot, c.v + c.vd(ms))

    def sleep(self):
        self.update_curr()
        c = self.curr
        if not self.eligible_v(c.v):
            c.delayed = True
            self.insert(c)
        else:
            self.update_lag(c)
            c.on_rq = False
        self.curr = None
        self.upd_min()
        self.schedule()

    def snap(self):
        V = self.V()
        self.snaps.append({
            "t": self.t, "V": V, "curr": None if self.curr is None else self.curr.i,
            "e": [[x.v, x.deadline, x.on_rq, x.delayed] for x in self.e]})

    def run(self):
        # start: hogs are forked at t=0 in order
        for x in self.e:
            if x.kind == "hog":
                self.place(x, True)
                x.on_rq = True
                self.insert(x)
                if self.curr is None:
                    self.schedule()
                else:
                    self.need = self.need or False
        self.schedule() if self.curr is None else None
        self.snap()
        nt = self.tick0 if self.tick0 > 0 else TICK
        while True:
            # candidate events
            tc = float("inf")
            c = self.curr
            if c is not None and c.kind == "periodic":
                tc = self.tlast + c.remaining
            tw, wx = float("inf"), None
            for x in self.e:
                if x.kind == "periodic" and not x.on_rq and x.pending is None and x.next_act < len(x.wakes):
                    if x.wakes[x.next_act] < tw:
                        tw, wx = x.wakes[x.next_act], x
            # a delayed (still queued) periodic task can also be woken
            for x in self.e:
                if x.kind == "periodic" and x.delayed and x.next_act < len(x.wakes) and x.wakes[x.next_act] < tw:
                    tw, wx = x.wakes[x.next_act], x
            tp = float("inf")
            if (self.polls and c is not None and c.kind == "periodic"
                    and self.nr_queued() > 1):
                stop = c.deadline
                if c.vprot > c.v:
                    stop = min(stop, c.vprot)
                tp = self.tlast + max(0.5, (stop - c.v) * c.w / 1024)
            t = min(tc, tw, nt, tp)
            if t > self.horizon:
                self.t = self.horizon
                self.update_curr()
                break
            self.t = t
            if t == tc:
                self.update_curr()
                c.fin.append(t - c.released)
                if c.next_act < len(c.wakes) and c.wakes[c.next_act] <= t:
                    # next release already passed: start it at once, no sleep
                    rel = c.wakes[c.next_act]
                    c.next_act += 1
                    c.remaining = c.work
                    c.lat.append(t - rel)
                    c.released = rel
                else:
                    self.sleep()
            elif t == tw:
                wx.next_act += 1
                self.wake(wx, t)
                if self.need:
                    self.schedule()
            else:
                self.update_curr()
                if self.need:
                    self.schedule()
                if t == nt:
                    nt += TICK
            self.snap()
        return self


def summary(sim):
    return {"runs": [[i, round(a, 6), round(b, 6)] for i, a, b in sim.runs],
            "lat": [[round(l, 6) for l in x.lat] for x in sim.e],
            "fin": [[round(l, 6) for l in x.fin] for x in sim.e]}


if __name__ == "__main__":
    spec = json.load(sys.stdin)
    s = Sim(spec["tasks"], spec["horizon"], spec.get("tick0", 0.0)).run()
    json.dump(summary(s), sys.stdout)
