"""Event-driven RIP (RFC 2453) after a single link failure, all destinations.

Model, per RFC 2453:
- hop-count metric, infinity 16;
- periodic full updates every 30 s, each timer re-armed with a random offset
  of +/-5 s (s3.8), with independent random phases;
- triggered updates carrying only changed routes: the first is sent at once,
  later ones are held until a random 1-5 s timer expires (s3.10.1);
- acceptance rule of s3.9.2 (adopt anything from the current next hop, else
  adopt only a strictly better metric);
- 180 s route timeout; unreachable routes keep being advertised at 16
  (the 120 s garbage-collection deletion is not modelled);
- split-horizon rule: none, simple split horizon, or poisoned reverse.
Message delay (propagation plus processing) is uniform in [1, 10] ms.
With triggered=False only periodic updates are sent (the setting of the
synchronous-round figure). Both ends of the failed link detect
the failure at t = 0 (interface down), the best case for RIP.
"""
import heapq
import random

INF = 16
PERIOD, JITTER, TIMEOUT = 30.0, 5.0, 180.0
QUIET = 400.0  # stop once no route has changed for this long (> timeout + period)


def shortest(adj, d):
    dist = [INF] * len(adj)
    dist[d] = 0
    fr = [d]
    while fr:
        nx = []
        for u in fr:
            for w in adj[u]:
                if dist[w] == INF:
                    dist[w] = dist[u] + 1
                    nx.append(w)
        fr = nx
    return dist


def loops(metric, hop, d):
    """Whether some router's packets for d go round in a circle."""
    for v in range(len(hop)):
        seen = set()
        while v != d and v not in seen and metric[v][d] < INF:
            seen.add(v)
            v = hop[v][d]
        if v in seen:
            return True
    return False


def simulate(adj, cut, rule, seed, horizon=900.0, triggered=True, delay=(0.001, 0.010), watch=None):
    rnd = random.Random(seed)
    n = len(adj)
    a, b = cut
    # converged state before the failure
    metric = [[0] * n for _ in range(n)]  # metric[v][d]
    hop = [[None] * n for _ in range(n)]
    for d in range(n):
        dist = shortest(adj, d)
        for v in range(n):
            metric[v][d] = dist[v]
            if v != d:
                hop[v][d] = min(w for w in adj[v] if dist[w] == dist[v] - 1)
    refresh = [[0.0] * n for _ in range(n)]
    nbrs = [list(x) for x in adj]
    nbrs[a].remove(b)
    nbrs[b].remove(a)
    changed = [set() for _ in range(n)]
    hold_until = [0.0] * n
    trig_pending = [False] * n
    ev = []
    seq = [0]

    def push(t, kind, *args):
        seq[0] += 1
        heapq.heappush(ev, (t, seq[0], kind, args))

    stats = {"trig_packets": 0, "trig_entries": 0, "route_changes": 0, "last_change": 0.0,
             "periodic_packets": 0, "max_metric_seen": 0, "looped": False}

    finite_adopt = {}

    def note_change(v, d, t):
        if metric[v][d] < INF:
            finite_adopt[(v, d)] = finite_adopt.get((v, d), 0) + 1
        changed[v].add(d)
        stats["route_changes"] += 1
        stats["last_change"] = t
        if watch == d and not stats["looped"]:
            stats["looped"] = loops(metric, hop, d)
        if triggered and not trig_pending[v]:
            trig_pending[v] = True
            push(max(t, hold_until[v]), "trig", v)

    def send(v, t, dests, kind):
        for y in nbrs[v]:
            entries = []
            for d in dests:
                m = metric[v][d]
                if hop[v][d] == y:
                    if rule == "split":
                        continue
                    if rule == "poison":
                        m = INF
                entries.append((d, m))
            if entries:
                stats[kind + "_packets"] += 1
                if kind == "trig":
                    stats["trig_entries"] += len(entries)
                push(t + rnd.uniform(*delay), "recv", y, v, entries)

    def recv(y, x, entries, t):
        for d, m in entries:
            if d == y:
                continue
            m = min(m + 1, INF)
            cur = metric[y][d]
            if hop[y][d] == x:
                if m < INF:
                    refresh[y][d] = t
                    push(t + TIMEOUT, "timeout", y, d, t)
                if m != cur:
                    metric[y][d] = m
                    stats["max_metric_seen"] = max(stats["max_metric_seen"], m if m < INF else 0)
                    note_change(y, d, t)
            elif m < cur:
                metric[y][d], hop[y][d] = m, x
                refresh[y][d] = t
                push(t + TIMEOUT, "timeout", y, d, t)
                stats["max_metric_seen"] = max(stats["max_metric_seen"], m)
                note_change(y, d, t)

    # failure at t = 0
    for x, y in ((a, b), (b, a)):
        for d in range(n):
            if hop[x][d] == y and metric[x][d] < INF:
                metric[x][d] = INF
                note_change(x, d, 0.0)
    for v in range(n):
        push(rnd.uniform(0, PERIOD), "periodic", v)
        for d in range(n):
            if v != d:
                push(refresh[v][d] + TIMEOUT, "timeout", v, d, refresh[v][d])
    while ev:
        t, _, kind, args = heapq.heappop(ev)
        if t > horizon or t - stats["last_change"] > QUIET:
            break
        if kind == "recv":
            recv(*args, t)
        elif kind == "periodic":
            v = args[0]
            send(v, t, range(n), "periodic")
            changed[v].clear()
            push(t + PERIOD + rnd.uniform(-JITTER, JITTER), "periodic", v)
        elif kind == "trig":
            v = args[0]
            trig_pending[v] = False
            if changed[v]:
                send(v, t, sorted(changed[v]), "trig")
                changed[v].clear()
            hold_until[v] = t + rnd.uniform(1, 5)
        elif kind == "timeout":
            v, d, stamp = args
            if refresh[v][d] == stamp and metric[v][d] < INF and hop[v][d] is not None:
                metric[v][d] = INF
                note_change(v, d, t)
    # correctness: final metrics equal shortest hop counts on the failed graph
    ok = all(metric[v][d] == min(shortest(nbrs, d)[v], INF) for d in range(n) for v in range(n))
    stats["correct"] = ok
    # routes that end unreachable but held a finite metric after the failure:
    # each such adoption is a step of counting to infinity
    stats["bogus_adoptions"] = sum(c for (v, d), c in finite_adopt.items() if metric[v][d] >= INF)
    return stats
