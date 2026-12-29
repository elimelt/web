"""Event-driven simulation of BGP for one prefix: the Python reference.

Each AS is one BGP speaker. On every UPDATE it stores the route in its
Adj-RIB-In, reruns the decision process and, for each neighbor, works out the
route it should now advertise. A changed route is sent at once, or, while the
neighbor's MinRouteAdvertisementInterval (MRAI) timer runs, when the timer
expires. MRAI covers withdrawals as well as announcements (RFC 4271, as
draft-ietf-idr-mrai-dep notes), unless the simulator is told to let
withdrawals go at once, as RFC 1771 did. Messages on one session arrive in order after
a delay drawn from a seeded mulberry32 generator.

Decision process: highest LOCAL_PREF (customer 200 > peer 150 > provider 100
under Gao-Rexford, all equal under "plain"), then shortest AS_PATH, then the
oldest route (RFC 5004, as GoBGP does for eBGP), then the lowest neighbor ID.
A route whose AS_PATH holds the speaker's own AS is ignored, and a speaker
does not send a neighbor a path that holds the neighbor's AS (it sends a
withdrawal instead if it had advertised something), as GoBGP does.

This file is written separately from the figure's TypeScript model and is used
to check it (figure_fixtures.json) and to produce the simulated numbers in the
note (sweep_sim.py).
"""

import heapq

LP = {"customer": 200, "peer": 150, "provider": 100}
D_MIN = 0.005  # seconds: per-message delay is uniform in [D_MIN, D_MIN + D_SPAN)
D_SPAN = 0.020


class Mulberry32:
    def __init__(self, seed):
        self.a = seed & 0xFFFFFFFF

    def __call__(self):
        self.a = (self.a + 0x6D2B79F5) & 0xFFFFFFFF
        t = self.a
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296


def rel_table(topo):
    rel = {n: {} for n in topo["nodes"]}
    for a, b, kind in topo["edges"]:
        if kind == "peer":
            rel[a][b] = rel[b][a] = "peer"
        else:
            rel[a][b] = "customer"
            rel[b][a] = "provider"
    return rel


class Sim:
    def __init__(self, topo, policy, mrai, seed, withdraw_at_once=False):
        self.topo = topo
        self.policy = policy
        self.mrai = mrai
        self.withdraw_at_once = withdraw_at_once
        self.rng = Mulberry32(seed)
        self.rel = rel_table(topo)
        self.nbrs = {n: sorted(self.rel[n]) for n in topo["nodes"]}
        self.rib_in = {n: {} for n in topo["nodes"]}  # neighbor -> (path, t)
        self.rib_out = {n: {m: None for m in self.nbrs[n]} for n in topo["nodes"]}
        self.timer = {n: {m: None for m in self.nbrs[n]} for n in topo["nodes"]}
        self.best = {n: None for n in topo["nodes"]}  # (path tuple, from) or None
        self.own = False
        self.queue = []
        self.seq = 0
        self.now = 0.0
        self.last_arrival = {}
        self.sent = 0
        self.withdrawals_sent = 0
        self.last_delivery = 0.0

    def lp(self, me, n):
        return LP[self.rel[me][n]] if self.policy == "gr" else 100

    def decide(self, me):
        if me == self.topo["origin"] and self.own:
            return ((), None)
        cands = []
        for n, (path, t) in self.rib_in[me].items():
            if path is None or me in path:
                continue
            cands.append((-self.lp(me, n), len(path), t, n, path))
        if not cands:
            return None
        cands.sort()
        c = cands[0]
        return (c[4], c[3])

    def export(self, me, m):
        b = self.best[me]
        if b is None:
            return None
        path, frm = b
        if frm is not None and self.policy == "gr" and self.rel[me][frm] != "customer" and self.rel[me][m] != "customer":
            return None
        out = (me,) + path
        if m in out:
            return None
        return out

    def push(self, t, kind, data):
        heapq.heappush(self.queue, (t, self.seq, kind, data))
        self.seq += 1

    def send(self, me, m, route):
        self.rib_out[me][m] = route
        self.sent += 1
        if route is None:
            self.withdrawals_sent += 1
        d = D_MIN + D_SPAN * self.rng()
        t = max(self.now + d, self.last_arrival.get((me, m), 0.0))
        self.last_arrival[(me, m)] = t
        self.push(t, "msg", (me, m, route))
        if self.mrai > 0 and not (route is None and self.withdraw_at_once):
            self.timer[me][m] = self.now + self.mrai
            self.push(self.now + self.mrai, "timer", (me, m))

    def refresh(self, me):
        self.best[me] = self.decide(me)
        for m in self.nbrs[me]:
            want = self.export(me, m)
            if want == self.rib_out[me][m]:
                continue
            if self.timer[me][m] is not None and not (want is None and self.withdraw_at_once):
                continue  # held until the MRAI timer expires
            self.send(me, m, want)

    def originate(self, on):
        self.own = on
        self.refresh(self.topo["origin"])

    def step(self):
        """Process one queued event; return a record of it, or None if idle."""
        while self.queue:
            t, _, kind, data = heapq.heappop(self.queue)
            self.now = t
            if kind == "msg":
                frm, to, route = data
                self.rib_in[to][frm] = (route, t)
                before = self.best[to]
                self.refresh(to)
                self.last_delivery = t
                return {"t": t, "kind": "msg", "from": frm, "to": to, "route": route,
                        "changed": before != self.best[to]}
            me, m = data
            if self.timer[me][m] != t:
                continue
            self.timer[me][m] = None
            want = self.export(me, m)
            if want != self.rib_out[me][m]:
                self.send(me, m, want)
                return {"t": t, "kind": "timer", "from": me, "to": m, "route": want, "changed": False}
        return None

    def run_to_quiet(self, limit=100000):
        out = []
        for _ in range(limit):
            r = self.step()
            if r is None:
                return out
            out.append(r)
        raise RuntimeError("did not converge")

    def reset_clock(self):
        """After quiescence (every timer has expired), restart time at 0.

        Route ages keep their order: each Adj-RIB-In timestamp is shifted by
        the same amount, so the oldest-route tie-break is unchanged."""
        t0 = self.now
        assert not self.queue
        self.now = 0.0
        self.last_arrival = {}
        self.sent = 0
        self.withdrawals_sent = 0
        self.last_delivery = 0.0
        for me in self.rib_in:
            for n, (route, t) in self.rib_in[me].items():
                self.rib_in[me][n] = (route, t - t0)


def scenario(topo, policy, event, mrai, seed, withdraw_at_once=False):
    """Run 'announce' from an empty network, or 'withdraw' from the state the
    announcement converged to. Returns the event records and the totals."""
    sim = Sim(topo, policy, mrai, seed, withdraw_at_once)
    if event == "withdraw":
        sim.originate(True)
        sim.run_to_quiet()
        sim.reset_clock()
        sim.originate(False)
    else:
        sim.originate(True)
    events = sim.run_to_quiet()
    return sim, events
