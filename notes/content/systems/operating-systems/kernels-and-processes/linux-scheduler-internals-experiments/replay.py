"""Replay a picklog recording and ask pick() what it would have chosen.

  python3 replay.py LOG.jsonl name:SLICE_MS:WEIGHT ...

From the kernel: each task's virtual runtime and the clock of its last
accounting, read from /proc/PID/sched at every change of runner. Rebuilt here,
because the file doesn't show them: the deadlines (v + slice at each new
request, and a used-up request is renewed at the next tick or wakeup) and whether a
sleeping task is still queued (it is while its v is ahead of V: DELAY_DEQUEUE).
"""
import gzip
import json
import sys

from eevdf_pick import pick

TICK = 4_000_000
BLUR = 20_000  # ns: picklog notices gaps longer than this
SETTLE = 200_000_000  # skip the start, when tasks are still being set up


def V(queue):
    """The even share: the average of all v, by weight."""
    weights = sum(t["weight"] for t in queue)
    return sum(t["weight"] * t["v"] for t in queue) / weights


def new_request(task):
    """On waking, or when the last request is used up."""
    size = task["slice"] * 1024 / task["weight"]
    task["deadline"] = task["v"] + size


def records(path):
    """Attach to each record when the runner got the CPU and, for each task
    asleep, when it will next ask to run (both on the kernel's clock)."""
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt") as f:
        R = [json.loads(line) for line in f]
    shift = min(r["mono"] - r["tasks"][r["run"]]["start"]
                for r in R if r["woke"])
    due = {}
    for r in reversed(R):
        r["at"] = r["tasks"][r["run"]]["start"]
        r["due"] = dict(due)
        if r["woke"]:
            due[r["run"]] = r["target"] - shift
    return [r for r in R if r["at"] > R[0]["at"] + SETTLE]


def ran(task, start, end, v_end, early):
    """Charge the runner up to end and renew its request where it passed its
    deadline: at once if early, else when the latest possible tick came."""
    speed = 1024 / task["weight"]
    v = v_end - (end - start) * speed
    while True:
        over = max(0, task["deadline"] - v) / speed     # time until it's used
        wait = 0 if early or task["naps"] else TICK
        start += over + wait
        if start >= end:
            break
        v = v_end - (end - start) * speed
        task["v"] = v
        new_request(task)
    task["v"] = v_end
    if v_end >= task["deadline"]:
        new_request(task)


def replay(path, spec, early=False):
    """Yield one decision per change of runner."""
    R = records(path)
    tasks = {n: dict(name=n, slice=s * 1e6, weight=w, naps=False)
             for n, (s, w) in spec.items()}
    for r in R:
        if r["woke"]:
            tasks[r["run"]]["naps"] = True
    prev, since, last, began = None, 0, R[0], 0
    for r in R:
        now, run = r["at"], r["run"]
        if prev is None:
            for n, t in tasks.items():
                t["v"] = r["tasks"][n]["v"]
                new_request(t)          # somewhere within its first request
                if early:
                    t["deadline"] -= t["slice"] / 2
                t["state"] = "gone" if r["tasks"][n]["asleep"] else "ready"
            prev, since, began = run, now, r["tasks"][run]["exec"]
            continue
        # a task that wasn't seen running must not have used any CPU
        whole = all(r["tasks"][n]["exec"] - last["tasks"][n]["exec"] < BLUR
                    for n in tasks if n != prev)
        last = r
        p = tasks[prev]
        ran(p, since, r["tasks"][prev]["start"], r["tasks"][prev]["v"],
            early)
        if run == prev:  # interrupted from outside, or its nap was already over
            since = now
            continue
        for n, t in tasks.items():
            asleep = r["tasks"][n]["asleep"] and r["due"].get(n, 1e30) > now - BLUR
            v = r["tasks"][n]["v"]
            if asleep and t["state"] == "ready":        # just went to sleep
                q = [x for x in tasks.values() if x["state"] != "gone"]
                t["state"] = "late" if t["v"] > V(q) else "gone"
            elif not asleep and t["state"] != "ready":  # awake again
                if t["state"] == "gone" or v != t["v"]:
                    t["v"] = v
                    new_request(t)
                t["state"] = "ready"
        q = [t for t in tasks.values() if t["state"] != "gone"]
        before = [dict(t) for t in q]
        choice = pick(q)
        while choice["state"] == "late":  # finish its dequeue and pick again
            choice["state"] = "gone"
            q.remove(choice)
            choice = pick(q)
        yield dict(at=now, run=run, rule=choice["name"], woke=r["woke"],
                   prev=prev, used=r["tasks"][prev]["exec"] - began,
                   whole=whole, V=V(q), queue=[dict(t) for t in q],
                   before=before)
        prev, since, began = run, now, r["tasks"][run]["exec"]


def parse(args):
    spec = {}
    for a in args:
        n, s, w = a.split(":")
        spec[n] = (float(s), int(w))
    return spec


def firm(queue):
    """Does the choice survive moving any number by the log's resolution?"""
    names = {pick(queue)["name"]}
    for t in queue:
        for key in ("v", "deadline"):
            for step in (-BLUR, BLUR):
                t[key] += step
                names.add(pick(queue)["name"])
                t[key] -= step
    return len(names) == 1


def check(path, spec):
    """A task outside the recording may interrupt for less than 20 us, which
    can't be seen here but renews requests, or a switch may be missed. So rebuild the deadlines twice,
    renewing as late and as early as possible, and judge the choices that come
    out the same both ways and don't hang on the last 20 us."""
    late = list(replay(path, spec))
    early = list(replay(path, spec, early=True))
    sure = [a for a, b in zip(late, early)
            if a["whole"] and a["rule"] == b["rule"]
            and firm(a["queue"]) and firm(b["queue"])]
    return late, sure, [d for d in sure if d["rule"] != d["run"]]


if __name__ == "__main__":
    total, other = [0, 0, 0], [0, 0]
    spec = parse(a for a in sys.argv[1:] if ":" in a)
    for path in (a for a in sys.argv[1:] if ":" not in a and a != "-v"):
        D, sure, miss = check(path, spec)
        for i, x in enumerate((D, sure, miss)):
            total[i] += len(x)
        for d in sure:
            for i, key in enumerate(("v", "deadline")):
                first = min(d["queue"], key=lambda t: t[key])
                other[i] += first["name"] == d["run"]
        if "-v" in sys.argv:
            for d in miss:
                print(" kernel", d["run"], "rule", d["rule"], "woke", d["woke"],
                      {t["name"]: (round((t["v"] - d["V"]) / 1e3),
                                   round((t["deadline"] - d["V"]) / 1e3))
                       for t in d["queue"]})
    print(f"{total[0]} changes of runner, {total[1]} "
          f"clear, {total[1] - total[2]} of those as pick() says")
    print(f"  for comparison, always the lowest v: {other[0]}, "
          f"always the earliest deadline: {other[1]}")
