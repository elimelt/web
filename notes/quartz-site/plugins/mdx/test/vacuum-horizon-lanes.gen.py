"""Reference for vacuum-horizon-lanes.test.mjs, written independently of model.ts.

Implements the horizon rule the figure simulates, event by event, as a
PostgreSQL-like proc array: each backend has a database, an xid (once it has
written) and an xmin (while a REPEATABLE READ snapshot is held). The horizon
for the updater's database is min(next xid, xid and xmin of every backend in
that database), as ComputeXidHorizons computes data_oldest_nonremovable.
Random session sets are simulated and the horizon at every tick, the pruning
of the row's page and VACUUM's counts are written as a fixture.

Run: python3 vacuum-horizon-lanes.gen.py > vacuum-horizon-lanes.fixture.json
"""
import json, random, sys

T, EVERY, SLOTS, FIRST = 100, 4, 4, 100


class Proc:
    def __init__(self, s):
        self.s, self.xid, self.xmin, self.alive = s, None, None, True


def run(sessions, vacuum):
    procs = [Proc(s) for s in sessions]
    nxt = FIRST
    heap = [dict(xmax=None, page=0, gone=False)]   # row versions
    pages = 1
    hot = 0
    horizons = []

    def oldest():
        h = nxt
        for p in procs:
            if p.alive and p.s["db"] == "same":
                for v in (p.xid, p.xmin):
                    if v is not None and v < h:
                        h = v
        return h

    def prune(page, h):
        for v in heap:
            if v["page"] == page and not v["gone"] and v["xmax"] is not None and v["xmax"] < h:
                v["gone"] = True

    def used(page):
        return sum(1 for v in heap if v["page"] == page and not v["gone"])

    for t in range(vacuum + 1):
        for p in procs:
            if p.s["end"] == t:
                p.alive, p.xid, p.xmin = False, None, None
        for p in procs:
            if p.alive and p.s["write"] == t:
                p.xid = nxt
                nxt += 1
        if t > 0 and t % EVERY == 0:
            x = nxt
            nxt += 1
            h = oldest()
            horizons.append([t, h])
            live = heap[-1]
            prune(live["page"], h)
            page = live["page"]
            if used(page) < SLOTS:
                hot += 1
            else:
                page = pages - 1
                if page != live["page"]:
                    prune(page, h)
                if used(page) >= SLOTS:
                    page = pages
                    pages += 1
            live["xmax"] = x
            heap.append(dict(xmax=None, page=page, gone=False))
        for p in procs:
            s = p.s
            first = s["query"] if s["write"] is None else min(s["query"], s["write"])
            if p.alive and s["level"] == "rr" and first == t and p.xmin is None:
                running = [q.xid for q in procs if q.alive and q.xid is not None]
                p.xmin = min(running + [nxt])
    h = oldest()
    dead = [v for v in heap if v["xmax"] is not None and not v["gone"]]
    return dict(horizon=h, removable=sum(v["xmax"] < h for v in dead), pinned=sum(v["xmax"] >= h for v in dead),
                pruned=sum(v["gone"] for v in heap), hot=hot, pages=pages, horizons=horizons)


def random_session(rng):
    a, b = sorted(rng.sample(range(0, T + 1), 2))
    q = rng.randint(a, b - 1)
    w = rng.randint(a, b - 1) if rng.random() < 0.5 else None
    return dict(level=rng.choice(["rc", "rr"]), db=rng.choice(["same", "same", "other"]), begin=a, query=q, write=w, end=b)


def main():
    rng = random.Random(16)
    cases = []
    for _ in range(200):
        sessions = [random_session(rng) for _ in range(rng.randint(0, 3))]
        vacuum = rng.randint(0, T)
        cases.append(dict(sessions=sessions, vacuum=vacuum, out=run(sessions, vacuum)))
    json.dump(cases, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
