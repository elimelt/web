"""Reference implementation of the ReplicationLag figure's simulation.

Written separately from the figure's model
(notes/quartz-site/plugins/mdx/src/components/replication-lag/model.ts) from
the same rules, and used to produce the test fixture:

    python3 replsim.py > ../../../../quartz-site/plugins/mdx/test/replication-lag.fixture.json

Rules. Each partition has a leader and followers. A write is appended by the
partition's current leader at the next LSN, acknowledged at once, and applied
by follower f lag[f] ms later, in order. Each client runs its operations in
order, starting each at max(its scheduled time, the end of its previous one).
A read returns the newest value of its key in the prefix its node has applied.
With a guarantee on, a read carries tokens, for each term the newest
(term, LSN) of
  ryw: the session's writes in the partition,
  mr:  the entries the session's previous reads of the partition saw,
  cp:  the positions in the partition that any entry the session has seen
       depends on (a write depends on everything its session wrote or saw in
       other partitions, and on what those entries depend on),
and waits until its node holds each of those exact entries; it fails at once if the node
holds another term's entry at that LSN or knows a later term that began at or
before it. A leader crash drops every delivery still in flight from it; after
`timeout` ms the live node with the longest log (first in node order on a tie)
leads the next term (a crashed node receives nothing more), and each other live node learns of it lag ms later and
then copies every entry it lacks at once. At equal times: crash and promotion,
then deliveries, then learning of a term, then operations; within a kind, the
order in which the events were created.
"""
import heapq, itertools, json, random, sys

PRIO = {"crash": 0, "promote": 0, "deliver": 1, "learn": 2, "op": 3}


def put(tokens, pos):
    """Keep the newest position per term in a {term: lsn} dict."""
    tm, lsn = pos
    tokens[tm] = max(tokens.get(tm, 0), lsn)


def run(sc, g):
    part_of = {k: p["id"] for p in sc["partitions"] for k in p["keys"]}
    pnodes = {p["id"]: p["nodes"] for p in sc["partitions"]}
    lag = {n: l for p in sc["partitions"] for n, l in p["lag"].items()}
    node_part = {n: p["id"] for p in sc["partitions"] for n in p["nodes"]}
    log = {n: [] for n in node_part}           # entries: dicts
    starts = {n: {1: 1} for n in node_part}     # term -> first LSN known
    alive = {n: True for n in node_part}
    lead = {p: ns[0] for p, ns in pnodes.items()}
    term = {p: 1 for p in pnodes}
    entries, reads = [], []
    sess = {}
    counter = itertools.count()
    q = []

    def add(t, kind, **kw):
        heapq.heappush(q, (t, PRIO[kind], next(counter), kind, kw))

    queues = {}
    for i, op in enumerate(sc["ops"]):
        queues.setdefault(op["client"], []).append(i)

    def schedule(client, free):
        if queues[client]:
            i = queues[client].pop(0)
            add(max(sc["ops"][i]["t"], free), "op", i=i)

    for c in list(queues):
        schedule(c, 0)
    if sc.get("crash"):
        add(sc["crash"]["t"], "crash", node=sc["crash"]["node"])

    def S(c):
        return sess.setdefault(c, {"w": {}, "seen": {}, "deps": {}})

    def verdict(n, pos):
        tm, lsn = pos
        if lsn <= len(log[n]):
            return "ok" if log[n][lsn - 1]["term"] == tm else "lost"
        covering = max(t for t, s in starts[n].items() if s <= lsn)
        return "lost" if covering > tm else "wait"

    waiting = []

    def attempt(r, t):
        n = r["node"]
        if not alive[n]:
            r.update(end=t, failed=True)
            return True
        v = [verdict(n, tk) for tk in r["tokens"]]
        if "lost" in v:
            r.update(end=t, failed=True)
            return True
        if all(x == "ok" for x in v):
            r["end"] = t
            r["observed"] = [e["id"] for e in log[n]]
            r["value"] = next((e["value"] for e in reversed(log[n]) if e["key"] == r["key"]), None)
            s = S(r["client"])
            if log[n]:
                put(s["seen"].setdefault(r["part"], {}), (log[n][-1]["term"], log[n][-1]["lsn"]))
            for e in log[n]:
                for p, toks in e["deps"].items():
                    for tm, lsn in toks.items():
                        put(s["deps"].setdefault(p, {}), (tm, lsn))
            return True
        return False

    def wake(n, t):
        for r in list(waiting):
            if r["node"] == n and attempt(r, t):
                waiting.remove(r)
                schedule(r["client"], t)

    while q:
        t, _, _, kind, kw = heapq.heappop(q)
        if t > sc["horizon"]:
            break
        if kind == "crash":
            n = kw["node"]
            alive[n] = False
            keep = []
            for item in q:
                if item[3] == "deliver" and item[4]["src"] == n:
                    continue
                keep.append(item)
            q[:] = keep
            heapq.heapify(q)
            add(t + sc["crash"]["timeout"], "promote", part=node_part[n])
        elif kind == "promote":
            p = kw["part"]
            live = [n for n in pnodes[p] if alive[n]]
            best = live[0]
            for n in live:
                if len(log[n]) > len(log[best]):
                    best = n
            term[p] += 1
            lead[p] = best
            first = len(log[best]) + 1
            starts[best][term[p]] = first
            for n in live:
                if n != best:
                    add(t + lag[n], "learn", node=n, term=term[p], first=first, src=best)
            wake(best, t)
        elif kind == "learn":
            n = kw["node"]
            starts[n][kw["term"]] = kw["first"]
            for e in log[kw["src"]][len(log[n]):]:
                add(t, "deliver", node=n, e=e, src=kw["src"])
            wake(n, t)
        elif kind == "deliver":
            n, e = kw["node"], kw["e"]
            if alive[n] and e["lsn"] == len(log[n]) + 1:
                log[n].append(e)
                wake(n, t)
        else:
            op = sc["ops"][kw["i"]]
            p = part_of[op["key"]]
            s = S(op["client"])
            if op["kind"] == "w":
                L = lead[p]
                if not alive[L]:
                    add(sc["crash"]["t"] + sc["crash"]["timeout"], "op", i=kw["i"])
                    continue
                deps = {}
                for other in set(s["w"]) | set(s["seen"]) | set(s["deps"]):
                    if other == p:
                        continue
                    d = {}
                    for src in ("w", "seen", "deps"):
                        for tm, lsn in s[src].get(other, {}).items():
                            put(d, (tm, lsn))
                    if d:
                        deps[other] = d
                e = {"id": len(entries), "part": p, "term": term[p], "lsn": len(log[L]) + 1, "key": op["key"],
                     "value": op.get("value", 0), "client": op["client"], "commit": t, "deps": deps}
                entries.append(e)
                log[L].append(e)
                put(s["w"].setdefault(p, {}), (e["term"], e["lsn"]))
                for n in pnodes[p]:
                    if n != L and alive[n]:
                        add(t + lag[n], "deliver", node=n, e=e, src=L)
                schedule(op["client"], t)
            else:
                toks = []
                for k, src in (("ryw", "w"), ("mr", "seen"), ("cp", "deps")):
                    if g[k]:
                        toks.extend(sorted(s[src].get(p, {}).items()))
                r = {"i": kw["i"], "client": op["client"], "key": op["key"], "part": p, "node": op["node"],
                     "start": t, "tokens": toks, "end": None, "failed": False, "observed": [], "value": None}
                reads.append(r)
                if attempt(r, t):
                    schedule(op["client"], t)
                else:
                    waiting.append(r)
    final = {p: [e["id"] for e in log[lead[p]]] for p in pnodes}
    lost = [e["id"] for e in entries if e["id"] not in final[e["part"]]]
    return {
        # Per read: op index, start, end, failed, value, number of entries observed.
        "reads": [[r["i"], r["start"], r["end"], r["failed"], r["value"], len(r["observed"])] for r in reads],
        # Per entry: term, LSN, commit time.
        "entries": [[e["term"], e["lsn"], e["commit"]] for e in entries],
        "lost": lost,
    }


def random_scenario(rng, crash):
    """One or two partitions, random lags and operations, integer times."""
    if crash or rng.random() < 0.5:
        parts = [{"id": "p", "keys": ["x", "y"], "nodes": ["L", "F1", "F2"],
                  "lag": {"F1": rng.randint(1, 30), "F2": rng.randint(1, 60)}}]
    else:
        parts = [{"id": "1", "keys": ["q"], "nodes": ["L1", "F1"], "lag": {"F1": rng.randint(1, 60)}},
                 {"id": "2", "keys": ["a"], "nodes": ["L2", "F2"], "lag": {"F2": rng.randint(1, 60)}}]
    keys = [k for p in parts for k in p["keys"]]
    node_of = {k: p["nodes"] for p in parts for k in p["keys"]}
    ops = []
    for _ in range(rng.randint(3, 9)):
        k = rng.choice(keys)
        t = rng.randint(0, 90)
        c = rng.choice("ABC")
        if rng.random() < 0.45:
            ops.append({"t": t, "client": c, "kind": "w", "key": k, "value": rng.randint(1, 9)})
        else:
            ops.append({"t": t, "client": c, "kind": "r", "key": k, "node": rng.choice(node_of[k])})
    ops.sort(key=lambda o: o["t"])
    sc = {"partitions": parts, "ops": ops, "horizon": 400}
    if crash:
        sc["crash"] = {"node": "L", "t": rng.randint(5, 80), "timeout": rng.randint(5, 40)}
        # The figure does not model reads at a crashed node beyond failing them; keep them off the old leader.
        for o in ops:
            if o["kind"] == "r" and o["node"] == "L":
                o["node"] = rng.choice(["F1", "F2"])
    return sc


def main():
    rng = random.Random(20261208)
    combos = [{"ryw": bool(b & 1), "mr": bool(b & 2), "cp": bool(b & 4)} for b in range(8)]
    cases = []
    for i in range(90):
        sc = random_scenario(rng, crash=i % 3 == 0)
        runs = [{"g": g, "out": run(sc, g)} for g in (combos[0], combos[7], rng.choice(combos[1:7]))]
        cases.append({"scenario": sc, "runs": runs})
    json.dump({"cases": cases}, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
