"""refsim.py: a simulation of Windows' page lists driven by page traces.

A model, not Windows. The figure's test holds it against a second
implementation, lunch/simulate.ts, which keeps its FIFO lists as queues with
lazy deletion where this one uses ordered dicts.

A trace is {"pages": n, "epochs": [[page, ...], ...], "writes": [[0/1, ...],
...], "code": [0/1, ...]}. make_lunch.py unpacks the traces and calls simulate().
"""
from collections import OrderedDict

UNTOUCHED, WS, STANDBY, MODIFIED, DISK, GONE = range(6)
# Page-life events of a watched process (bit flags), as numbers to add up.
EV_FIRST, EV_SOFT, EV_HARD, EV_TRIM, EV_WRITE, EV_REPURPOSE, EV_PREFETCH = 1, 2, 4, 8, 16, 32, 64


def thresholds(frames):
    low = max(8, round_half_even_js(frames * 0.04))
    return low, 2 * low, max(16, round_half_even_js(frames * 0.08))


def round_half_even_js(x):
    # JavaScript Math.round: halves round up.
    import math
    return int(math.floor(x + 0.5))


class Proc:
    def __init__(self, trace, prio, wsmax):
        n = trace["pages"]
        self.t = trace
        self.prio = prio
        self.wsmax = float("inf") if wsmax is None else wsmax
        self.state = [UNTOUCHED] * n
        self.dirty = [0] * n
        self.acc = [0] * n
        self.age = [0] * n
        self.evicted = [-1] * n
        self.ws = set()
        self.alive = True


def simulate(procs, passes, frames, prio_lists, superfetch, watch=None, prio_trim=True):
    """prio_trim: low priority is trimmed first; otherwise only age counts. With watch = a process index, also returns life: per pass, a dict
    page -> event flags for that process's pages that had an event, and its
    pages' states at the end of the pass."""
    low, high, modmax = thresholds(frames)
    life = {"events": [], "states": []} if watch is not None else None
    cur = {}

    def note(pi, page, ev):
        if watch is not None and pi == watch:
            cur[page] = cur.get(page, 0) | ev
    zeroed, free = frames, 0
    clock = 0
    writes = prefetched = repurposed = 0
    standby = [OrderedDict() for _ in range(8 if prio_lists else 1)]
    modified = OrderedDict()
    nph = max(p["phase"] for p in passes) + 1
    phases = [[[0, 0, 0] for _ in procs] for _ in range(nph)]
    snaps = []

    def sq(pi):
        return standby[procs[pi].prio if prio_lists else 0]

    def to_standby(pi, page):
        procs[pi].state[page] = STANDBY
        sq(pi)[(pi, page)] = True

    def to_modified(pi, page):
        procs[pi].state[page] = MODIFIED
        modified[(pi, page)] = True

    def trim(pi, page):
        p = procs[pi]
        p.ws.discard(page)
        p.acc[page] = 0
        note(pi, page, EV_TRIM)
        (to_modified if p.dirty[page] else to_standby)(pi, page)

    def nmod():
        return len(modified)

    def nstandby():
        return sum(len(q) for q in standby)

    def write_mod(keep):
        nonlocal writes
        while len(modified) > keep:
            (pi, page), _ = modified.popitem(last=False)
            procs[pi].dirty[page] = 0
            writes += 1
            note(pi, page, EV_WRITE)
            to_standby(pi, page)

    def repurpose():
        nonlocal clock, repurposed
        for q in standby:
            if q:
                (pi, page), _ = q.popitem(last=False)
                procs[pi].state[page] = DISK
                procs[pi].evicted[page] = clock
                clock += 1
                repurposed += 1
                note(pi, page, EV_REPURPOSE)
                return True
        return False

    def since(p, page):
        return 0 if p.acc[page] else p.age[page] + 1

    def trim_own(pi, except_page):
        p = procs[pi]
        cands = [pg for pg in p.ws if pg != except_page]
        if not cands:
            return False
        best = min(cands, key=lambda pg: (-since(p, pg), pg))
        trim(pi, best)
        return True

    def frame(pi, page, zero):
        nonlocal zeroed, free
        while True:
            if zero and zeroed > 0:
                zeroed -= 1
                return
            if free > 0:
                free -= 1
                return
            if zeroed > 0:
                zeroed -= 1
                return
            if repurpose():
                return
            if nmod() > 0:
                write_mod(0)
                continue
            if trim_own(pi, page):
                continue
            other = next(j for j, q in enumerate(procs) if j != pi and q.alive and q.ws)
            trim_own(other, -1)

    def add_ws(pi, page, dirty):
        p = procs[pi]
        p.state[page] = WS
        p.dirty[page] = 1 if dirty else 0
        p.acc[page] = 1
        p.age[page] = 0
        p.ws.add(page)
        if len(p.ws) > p.wsmax:
            trim_own(pi, page)

    for ps in passes:
        soft = [0] * len(procs)
        hard = [0] * len(procs)
        first = [0] * len(procs)
        for pi, e in ps["run"]:
            p = procs[pi]
            for page, w in zip(p.t["epochs"][e], p.t["writes"][e]):
                s = p.state[page]
                if s == WS:
                    p.acc[page] = 1
                    if w:
                        p.dirty[page] = 1
                elif s == STANDBY:
                    del sq(pi)[(pi, page)]
                    soft[pi] += 1
                    note(pi, page, EV_SOFT)
                    add_ws(pi, page, w)
                elif s == MODIFIED:
                    del modified[(pi, page)]
                    soft[pi] += 1
                    note(pi, page, EV_SOFT)
                    add_ws(pi, page, True)
                elif s == UNTOUCHED:
                    first[pi] += 1
                    note(pi, page, EV_FIRST)
                    image = p.t["code"][page] == 1
                    frame(pi, page, not image)
                    add_ws(pi, page, w if image else True)
                elif s == DISK:
                    hard[pi] += 1
                    note(pi, page, EV_HARD)
                    frame(pi, page, False)
                    add_ws(pi, page, w)
        for pi in ps.get("exit", []):
            p = procs[pi]
            n_on = sum(1 for k in list(modified) if k[0] == pi)
            n_sb = 0
            for q in standby:
                for k in [k for k in q if k[0] == pi]:
                    del q[k]
                    n_sb += 1
            for k in [k for k in modified if k[0] == pi]:
                del modified[k]
            free += len(p.ws) + n_sb + n_on
            p.ws = set()
            p.state = [GONE] * len(p.state)
            p.alive = False
        for p in procs:
            if not p.alive:
                continue
            for page in p.ws:
                if p.acc[page]:
                    p.acc[page] = 0
                    p.age[page] = 0
                elif p.age[page] < 65535:
                    p.age[page] += 1
        avail = zeroed + free + nstandby()
        if avail < low:
            cands = []
            for pi, p in enumerate(procs):
                if not p.alive:
                    continue
                for page in p.ws:
                    if p.age[page] >= 1:
                        cands.append((p.prio if prio_trim else 0, -p.age[page], pi, page))
            cands.sort()
            for _, _, pi, page in cands:
                if avail >= high:
                    break
                trim(pi, page)
                avail += 1
        if nmod() > modmax:
            write_mod(modmax // 4)
        elif zeroed + free + nstandby() < low:
            write_mod(0)
        if superfetch and ps.get("exit"):
            want = []
            for pi, p in enumerate(procs):
                if not p.alive:
                    continue
                for page, s in enumerate(p.state):
                    if s == DISK and p.evicted[page] >= 0:
                        want.append((-p.evicted[page], pi, page))
            want.sort()
            for _, pi, page in want:
                if zeroed + free <= high:
                    break
                if free > 0:
                    free -= 1
                else:
                    zeroed -= 1
                procs[pi].dirty[page] = 0
                to_standby(pi, page)
                prefetched += 1
                note(pi, page, EV_PREFETCH)
        zeroed += free
        free = 0
        for pi in range(len(procs)):
            c = phases[ps["phase"]][pi]
            c[0] += soft[pi]
            c[1] += hard[pi]
            c[2] += first[pi]
        per_sb = [0] * len(procs)
        for q in standby:
            for (pi, _) in q:
                per_sb[pi] += 1
        per_mod = [0] * len(procs)
        for (pi, _) in modified:
            per_mod[pi] += 1
        snaps.append([[len(p.ws) for p in procs], per_sb, per_mod, zeroed + free])
        if life is not None:
            life["events"].append(dict(cur))
            life["states"].append(list(procs[watch].state))
            cur.clear()
    out = {"phases": phases, "writes": writes, "prefetched": prefetched,
           "repurposed": repurposed, "snaps": snaps}
    if life is not None:
        out["life"] = life
    return out
