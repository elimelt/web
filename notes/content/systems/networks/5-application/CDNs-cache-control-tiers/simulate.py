"""An independent simulator for the CacheControlTiers figure.

Generates the same request trace as the figure (mulberry32, seed 461: 4,000
requests over a day from 60 clients behind 4 proxies, 400 objects with Zipf
popularity, exponent 1) and runs it through a browser cache per client, a
proxy cache per group of clients, one CDN edge and the origin, applying
RFC 9111's rules for Cache-Control. Written separately from the figure's
model.ts; the figure's test compares the two on every header below.

Run:  python3 simulate.py > fixtures.json
"""

import json
import math

HEADERS = [
    "max-age=60, s-maxage=86400",
    "max-age=3600",
    "max-age=600, private",
    "private, max-age=600",
    "no-cache",
    "no-store",
    "public, s-maxage=300",
    "max-age=0",
    "",
    "MAX-AGE=86400",
    "no-cache, max-age=3600",
    "s-maxage=3600, max-age=abc",
    "max-age=\"120\"",
]
RTT = {"browser": 0, "proxy": 2, "edge": 10, "origin": 160}


def mulberry32(seed):
    a = seed & 0xFFFFFFFF

    def imul(x, y):
        return (x * y) & 0xFFFFFFFF

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & 0xFFFFFFFF) ^ t
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return nxt


def trace(seed=461, n=4000, clients=60, objects=400, s=1.0, seconds=86400):
    rng = mulberry32(seed)
    cum, total = [], 0.0
    for k in range(1, objects + 1):
        total += 1 / math.pow(k, s)
        cum.append(total)
    out = []
    for _ in range(n):
        t = rng() * seconds
        c = math.floor(rng() * clients)
        u = rng() * total
        o = next(i for i, x in enumerate(cum) if x > u)
        out.append((t, c, o))
    out.sort(key=lambda r: r[0])
    return out


def directives(header):
    d = {}
    for item in header.split(","):
        item = item.strip()
        if not item:
            continue
        name, _, value = item.partition("=")
        name = name.strip().lower()
        value = value.strip().strip('"')
        if name in ("max-age", "s-maxage"):
            d[name] = int(value) if value.isdigit() else 0
        else:
            d[name] = True
    return d


def lifetime(d, shared):
    """(stores, lifetime) for one cache."""
    if "no-store" in d or (shared and "private" in d):
        return False, 0
    if "no-cache" in d:
        return True, 0
    if shared and "s-maxage" in d:
        return True, d["s-maxage"]
    return True, d.get("max-age", 0)


def simulate(header, reqs, https=False, proxies=4):
    d = directives(header)
    rules = {"browser": lifetime(d, False), "proxy": lifetime(d, True), "edge": lifetime(d, True)}
    caches = {"browser": {}, "proxy": {}, "edge": {}}
    count = {k: {"hits": 0, "revalidated": 0, "misses": 0} for k in caches}
    origin = {"full": 0, "notModified": 0}
    total_ms = 0
    for t, c, o in reqs:
        names = ["browser"] + ([] if https else ["proxy"]) + ["edge"]
        keys = {"browser": (c, o), "proxy": (c % proxies, o), "edge": o}
        state = {"deepest": "browser"}

        def get(i, conditional):
            if i == len(names):
                state["deepest"] = "origin"
                origin["notModified" if conditional else "full"] += 1
                return t
            name = names[i]
            if i > 0 and state["deepest"] != "origin":
                state["deepest"] = name
            stores, life = rules[name]
            store, key = caches[name], keys[name]
            if key in store:
                if t - store[key] < life:
                    count[name]["hits"] += 1
                    return store[key]
                count[name]["revalidated"] += 1
                store[key] = get(i + 1, True)
                return store[key]
            count[name]["misses"] += 1
            born = get(i + 1, conditional)
            if stores and not conditional:
                store[key] = born
            return born

        get(0, False)
        total_ms += RTT[state["deepest"]]
    return {**count, "origin": origin, "ttfb": total_ms / len(reqs)}


def main():
    reqs = trace()
    cases = []
    for h in HEADERS:
        for https in (False, True):
            cases.append({"header": h, "https": https, "result": simulate(h, reqs, https)})
    periodic = []
    for period, max_age in [(60, 300), (60, 290), (45, 3600), (600, 60), (100, 100)]:
        reqs1 = [(k * period, 0, 0) for k in range(200)]
        periodic.append({"period": period, "maxAge": max_age, "result": simulate(f"max-age={max_age}", reqs1)})
    print(json.dumps({"trace_head": reqs[:5], "cases": cases, "periodic": periodic}, indent=1))


if __name__ == "__main__":
    main()
