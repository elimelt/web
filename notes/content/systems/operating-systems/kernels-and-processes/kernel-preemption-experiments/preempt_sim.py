#!/usr/bin/env python3
"""Reference simulator for the preemption-model figure, written independently
of the figure's TypeScript model (a 1-microsecond time-stepped state machine
instead of an event list). It encodes when each Linux preemption model acts on
a reschedule request, as the kernel source and Documentation/scheduler/
sched-preemption.rst describe:

  none       TIF_NEED_RESCHED is honored on return to user space and at
             cond_resched(); preempt_schedule() and irqentry_exit_cond_resched()
             are disabled.
  voluntary  as none, and might_sleep() sites also call cond_resched().
  full       honored on any return from interrupt to preemptible kernel code
             and at the preempt_enable() that ends a non-preemptible section;
             cond_resched() is a no-op.
  lazy       as full for RT/DL wakeups; a fair-class wakeup sets
             TIF_NEED_RESCHED_LAZY, which only the return to user space acts
             on, until the next tick promotes it to TIF_NEED_RESCHED.
  rt         as full, and spinlock_t sections are preemptible (sleeping locks);
             raw spinlock or interrupt-off sections are not.

Scenario: segments [[start, end, kind]] covering [0, horizon), kind in
user | kernel | spin (spinlock_t held) | raw (raw spinlock / irqs off);
points [[t, "cond" | "sleep"]]; tick period and phase; wake time and the woken
task's class (rt | fair). After the horizon the hog is in user space.

usage: python3 preempt_sim.py FIXTURE.json [N]   (random scenarios + results)
"""
import json, random, sys

MODELS = ["none", "voluntary", "full", "lazy", "rt"]

def kind_at(sc, t):
    for a, b, k in sc["segments"]:
        if a <= t < b:
            return k
    return "user"

def preemptible_kernel(kind, model):
    if kind == "kernel":
        return True
    if kind == "spin":
        return model == "rt"
    return False

def simulate(sc, model):
    """Return (switch_time, reason)."""
    w = sc["wake"]
    flag = "L" if (sc["cls"] == "fair" and model == "lazy") else "N"
    full_like = model in ("full", "lazy", "rt")
    points = {}
    for t, p in sc["points"]:
        points.setdefault(t, set()).add(p)
    t = w
    horizon = sc["segments"][-1][1] if sc["segments"] else 0
    while True:
        k = kind_at(sc, t)
        prev = kind_at(sc, t - 1) if t > 0 else k
        # 1. interrupt exit: at the wakeup itself and at each tick
        is_tick = t > w and (t - sc["tick0"]) % sc["tick"] == 0
        if is_tick and flag == "L":
            flag = "N"
        if t == w or is_tick:
            if k == "user":
                return t, "irq-user"
            if flag == "N" and full_like and preemptible_kernel(k, model):
                return t, "irq-kernel" if t == w else "tick"
        # 2. a section boundary at t (previous microsecond had another kind)
        if t > w and prev != k:
            if k == "user":
                return t, "return-user"
            if flag == "N" and full_like and not preemptible_kernel(prev, model) and preemptible_kernel(k, model):
                return t, "preempt-enable"
        # 3. explicit preemption points
        if k == "kernel" and flag == "N" and t in points:
            if model in ("none", "voluntary") and "cond" in points[t]:
                return t, "cond_resched"
            if model == "voluntary" and "sleep" in points[t]:
                return t, "might_sleep"
        if t >= horizon:
            return t, "return-user"
        t += 1

def random_scenario(rng):
    t, segs = 0, []
    for _ in range(rng.randint(1, 7)):
        k = rng.choice(["user", "kernel", "kernel", "spin", "raw"])
        d = rng.randint(1, 3000)
        if segs and segs[-1][2] == k:
            segs[-1][1] += d
        else:
            segs.append([t, t + d, k])
        t += d
    pts = []
    for _ in range(rng.randint(0, 12)):
        pts.append([rng.randint(0, t), rng.choice(["cond", "sleep"])])
    pts.sort()
    return dict(segments=segs, points=pts, tick=rng.choice([1000, 4000]), tick0=rng.randint(0, 999),
                wake=rng.randint(0, t), cls=rng.choice(["rt", "fair"]))

if __name__ == "__main__":
    out = sys.argv[1]; n = int(sys.argv[2]) if len(sys.argv) > 2 else 400
    rng = random.Random(20261211)
    fx = []
    for _ in range(n):
        sc = random_scenario(rng)
        sc["expect"] = {m: list(simulate(sc, m)) for m in MODELS}
        fx.append(sc)
    json.dump(fx, open(out, "w"), separators=(",", ":"))
    print(f"wrote {len(fx)} scenarios to {out}")
