"""Packet fair-queueing schedulers and an exact fluid GPS reference.

Packets are (arrival_time_s, length_bytes, flow_id). The link sends C bytes/s.
Every scheduler is non-preemptive and work-conserving. Each returns a list of
departure times (same order as the input packets) plus a work counter.
"""
import heapq
from collections import deque, defaultdict


class GPS:
    """Fluid generalized processor sharing with exact virtual time.

    V advances at C / (sum of weights of flows backlogged in the fluid system).
    A flow is fluid-backlogged while V < finish tag of its last packet.
    Arrivals must be fed in time order; advance() may be called with any
    non-decreasing time.
    """

    def __init__(self, C, weights=None):
        self.C = C
        self.w = weights or defaultdict(lambda: 1.0)
        self.V = 0.0
        self.t = 0.0
        self.W = 0.0                      # sum of weights of backlogged flows
        self.last_F = {}                  # flow -> finish tag of its last packet
        self.heap = []                    # (F, seq, flow, pkt_index)
        self.depart = {}                  # pkt_index -> fluid departure time
        self.events = 0                   # fluid completions processed
        self.max_events_per_update = 0
        self.flow_exits = 0               # flows leaving the fluid backlog
        self.max_exits_per_update = 0
        self._seq = 0

    def advance(self, t):
        n = 0
        x = 0
        while self.heap and self.W > 0:
            F = self.heap[0][0]
            dt = (F - self.V) * self.W / self.C
            if self.t + dt > t:
                break
            self.t += dt
            self.V = F
            while self.heap and self.heap[0][0] <= F:
                _, _, flow, idx = heapq.heappop(self.heap)
                self.depart[idx] = self.t
                n += 1
                if self.last_F[flow] <= F:          # flow leaves the fluid backlog
                    self.W -= self.w[flow]
                    x += 1
            if self.W < 1e-12:
                self.W = 0.0
        if self.W > 0:
            self.V += (t - self.t) * self.C / self.W
        self.t = t
        self.events += n
        self.max_events_per_update = max(self.max_events_per_update, n)
        self.flow_exits += x
        self.max_exits_per_update = max(self.max_exits_per_update, x)

    def arrive(self, t, L, flow, idx):
        self.advance(t)
        prev = self.last_F.get(flow, 0.0)
        if prev <= self.V:                          # flow was idle in the fluid system
            self.W += self.w[flow]
            prev = self.V
        S = prev
        F = S + L / self.w[flow]
        self.last_F[flow] = F
        heapq.heappush(self.heap, (F, self._seq, flow, idx))
        self._seq += 1
        return S, F

    def finish(self):
        self.advance(float("inf") if not self.heap else self.t + 1e18)


def gps(pkts, C, weights=None):
    g = GPS(C, weights)
    tags = []
    for i, (a, L, f) in enumerate(pkts):
        tags.append(g.arrive(a, L, f, i))
    g.finish()
    return [g.depart[i] for i in range(len(pkts))], tags, g


def _run(pkts, C, choose_init, on_arrive, pick, on_start=None):
    """Generic non-preemptive packet-system loop."""
    n = len(pkts)
    order = sorted(range(n), key=lambda i: (pkts[i][0], i))
    dep = [None] * n
    st = choose_init()
    T = 0.0
    k = 0
    done = 0
    while done < n:
        if st["empty"]() and k < n and pkts[order[k]][0] > T:
            T = pkts[order[k]][0]
        while k < n and pkts[order[k]][0] <= T:
            on_arrive(st, order[k], T)
            k += 1
        i = pick(st, T)
        if on_start:
            on_start(st, i)
        T += pkts[i][1] / C
        dep[i] = T
        done += 1
    return dep, st


def fifo(pkts, C):
    def init():
        q = deque()
        return {"q": q, "empty": lambda: not q, "work": 0}

    def arrive(st, i, T):
        st["q"].append(i)

    def pick(st, T):
        st["work"] += 1
        return st["q"].popleft()

    dep, st = _run(pkts, C, init, arrive, pick)
    return dep, {"ops": st["work"]}


def _tagged(pkts, C, weights, mode):
    """WFQ (smallest GPS finish tag), WF2Q (smallest finish among GPS-eligible),
    SCFQ (self-clocked finish tags) and SFQ (start-time fair queueing)."""
    w = weights or defaultdict(lambda: 1.0)
    g = GPS(C, w) if mode in ("wfq", "wf2q") else None
    state = {"heap": [], "ops": 0, "v": 0.0, "lastF": {}, "maxF": 0.0,
             "queues": defaultdict(deque), "tags": {}}
    state["empty"] = lambda: not any(state["queues"].values())

    def push(f):
        i = state["queues"][f][0]
        S, F = state["tags"][i]
        heapq.heappush(state["heap"], (S if mode == "sfq" else F, i, f))
        state["ops"] += max(1, len(state["heap"]).bit_length())

    def arrive(st, i, T):
        a, L, f = pkts[i]
        if g is not None:
            S, F = g.arrive(a, L, f, i)
        else:
            if mode == "sfq" and st["empty"]():
                st["v"] = st["maxF"]
            prev = st["lastF"].get(f, 0.0)
            S = max(prev, st["v"])
            F = S + L / w[f]
            st["lastF"][f] = F
        st["tags"][i] = (S, F)
        q = st["queues"][f]
        q.append(i)
        if mode != "wf2q" and len(q) == 1:
            push(f)          # a flow's tags increase, so only its head is in the heap

    def pick(st, T):
        if mode == "wf2q":
            g.advance(T)
            best = None
            heads = [(f, q[0]) for f, q in st["queues"].items() if q]
            st["ops"] += len(heads)            # linear scan; WF2Q+ uses two heaps
            for f, i in heads:
                S, F = st["tags"][i]
                if S <= g.V + 1e-9 and (best is None or (F, i) < best[0]):
                    best = ((F, i), f)
            if best is None:                   # cannot happen for exact GPS; guard
                best = min((((st["tags"][i][1], i), f) for f, i in heads))
            st["queues"][best[1]].popleft()
            return best[0][1]
        _, i, f = heapq.heappop(state["heap"])
        st["ops"] += max(1, (len(state["heap"]) + 1).bit_length())
        st["queues"][f].popleft()
        if st["queues"][f]:
            push(f)
        return i

    def start(st, i):
        S, F = st["tags"][i]
        if mode == "scfq":
            st["v"] = F
        elif mode == "sfq":
            st["v"] = S
            st["maxF"] = max(st["maxF"], F)

    dep, st = _run(pkts, C, lambda: state, arrive, pick, start)
    info = {"ops": st["ops"]}
    if g is not None:
        g.finish()
        info["gps_events"] = g.events
        info["gps_max_events_per_update"] = g.max_events_per_update
        info["gps_flow_exits"] = g.flow_exits
        info["gps_max_exits_per_update"] = g.max_exits_per_update
    return dep, info


def wfq(pkts, C, weights=None):
    return _tagged(pkts, C, weights, "wfq")


def wf2q(pkts, C, weights=None):
    return _tagged(pkts, C, weights, "wf2q")


def scfq(pkts, C, weights=None):
    return _tagged(pkts, C, weights, "scfq")


def sfq(pkts, C, weights=None):
    return _tagged(pkts, C, weights, "sfq")


def drr(pkts, C, quantum, weights=None):
    """Deficit round robin (Shreedhar and Varghese), one packet per decision.

    ops counts flow visits (each visit adds a quantum) plus packets sent.
    """
    w = weights or defaultdict(lambda: 1.0)
    st = {"queues": defaultdict(deque), "active": deque(), "deficit": defaultdict(float),
          "cur": None, "visits": 0, "sent": 0, "max_visits_per_pkt": 0}
    st["empty"] = lambda: not st["active"] and st["cur"] is None

    def arrive(s, i, T):
        f = pkts[i][2]
        q = s["queues"][f]
        if not q and f != s["cur"]:
            s["active"].append(f)
            s["deficit"][f] = 0.0
        q.append(i)

    def pick(s, T):
        v = 0
        while True:
            f = s["cur"]
            if f is None:
                f = s["active"].popleft()
                s["cur"] = f
                s["deficit"][f] += quantum * w[f]
                s["visits"] += 1
                v += 1
            q = s["queues"][f]
            if q and pkts[q[0]][1] <= s["deficit"][f]:
                i = q.popleft()
                s["deficit"][f] -= pkts[i][1]
                if not q:
                    s["deficit"][f] = 0.0
                    s["cur"] = None
                s["sent"] += 1
                s["max_visits_per_pkt"] = max(s["max_visits_per_pkt"], v)
                return i
            # head does not fit: end this flow's turn, keep its deficit
            s["cur"] = None
            if q:
                s["active"].append(f)

    dep, s = _run(pkts, C, lambda: st, arrive, pick)
    return dep, {"ops": s["visits"] + s["sent"], "visits": s["visits"],
                 "max_visits_per_pkt": s["max_visits_per_pkt"]}


def drr_rounds(flows, quantum):
    """Round-by-round DRR on backlogged queues (the figure's model).
    flows: list of lists of packet sizes. Returns list of rounds; each round a
    list of (flow, sent sizes, deficit after)."""
    qs = [deque(f) for f in flows]
    D = [0] * len(flows)
    rounds = []
    while any(qs):
        r = []
        for k, q in enumerate(qs):
            if not q:
                continue
            D[k] += quantum
            sent = []
            while q and q[0] <= D[k]:
                L = q.popleft()
                D[k] -= L
                sent.append(L)
            if not q:
                D[k] = 0
            r.append((k, sent, D[k]))
        rounds.append(r)
    return rounds
