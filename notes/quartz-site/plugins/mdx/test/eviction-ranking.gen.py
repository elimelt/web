# Writes eviction-ranking.fixture.json: random pod sets with the kubelet's
# memory-pressure eviction order and the kernel's OOM-kill order, computed by
# a Python port written from the Kubernetes v1.38.0 and Linux sources rather
# than from the figure's model.
#
#   python3 -I test/eviction-ranking.gen.py
#
# - pkg/kubelet/eviction/helpers.go, rankMemoryPressure:
#   orderedBy(exceedMemoryRequests, priority, memory).Sort(pods). Go's
#   sort.Sort is not stable, so the generator draws usages that never tie.
# - pkg/kubelet/qos/policy.go, GetContainerOOMScoreAdjust: Guaranteed -997,
#   BestEffort 1000, Burstable 1000 - 1000*request/capacity in integer bytes,
#   clamped to [3, 999].
# - mm/oom_kill.c, oom_badness: rss pages + oom_score_adj * (totalpages / 1000).
import functools, json, os, random

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "eviction-ranking.fixture.json")
MIB = 1 << 20
PAGE = 4096


def qos(p):
    if p["request"] == 0 and p["limit"] == 0:
        return "BestEffort"
    if p["limit"] != 0 and p["request"] == p["limit"]:
        return "Guaranteed"
    return "Burstable"


def adj(p, cap_mib):
    q = qos(p)
    if q == "Guaranteed":
        return -997
    if q == "BestEffort":
        return 1000
    req = p["request"] * MIB
    cap = cap_mib * MIB
    a = 1000 - (1000 * req) // cap  # both positive, so floor equals Go's truncation
    if a < 3:
        return 3
    if a == 1000:
        return 999
    return a


def badness(p, cap_mib):
    totalpages = cap_mib * MIB // PAGE
    rss = round(p["usage"] * MIB / PAGE)
    return rss + adj(p, cap_mib) * (totalpages // 1000)


def cmp_bool(a, b):
    if a == b:
        return 0
    return -1 if a else 1


def kubelet_cmp(p1, p2):
    c = cmp_bool(p1["usage"] > p1["request"], p2["usage"] > p2["request"])
    if c:
        return c
    if p1["priority"] != p2["priority"]:
        return -1 if p1["priority"] < p2["priority"] else 1
    x1 = p1["usage"] - p1["request"]
    x2 = p2["usage"] - p2["request"]
    return (x2 > x1) - (x2 < x1)


def main():
    rng = random.Random(1380)
    cases = []
    for _ in range(150):
        cap = rng.choice([2048, 4096, 8192, 16384, 65536])
        pods = []
        for i in range(rng.randint(2, 8)):
            kind = rng.choice(["G", "Bu", "BE", "Bu"])
            if kind == "BE":
                request = limit = 0
            elif kind == "G":
                request = limit = rng.choice([64, 128, 256, 512, 1024, 2048])
            else:
                request = rng.choice([0, 32, 64, 128, 256, 512, 1024, 3000])
                limit = rng.choice([0, request * 2 or 256, request * 4 or 512])
                if limit and limit == request:
                    limit = request * 2
            top = limit or cap
            usage = round(rng.uniform(0, top), 3)
            if limit and request and request == limit:
                usage = min(usage, limit)
            pods.append({"name": f"p{i}", "request": request, "limit": limit, "usage": usage, "priority": rng.choice([0, 0, 1000, 100000])})
        kub = sorted(range(len(pods)), key=functools.cmp_to_key(lambda a, b: kubelet_cmp(pods[a], pods[b])))
        bad = [badness(p, cap) for p in pods]
        ker = sorted(range(len(pods)), key=lambda i: -bad[i])
        cases.append({
            "capacity": cap,
            "pods": pods,
            "kubelet": kub,
            "kernel": ker,
            "adj": [adj(p, cap) for p in pods],
            "badness": bad,
            "qos": [qos(p) for p in pods],
        })
    with open(OUT, "w") as f:
        json.dump({"cases": cases}, f, separators=(",", ":"))
    print(len(cases), "cases")


if __name__ == "__main__":
    main()
