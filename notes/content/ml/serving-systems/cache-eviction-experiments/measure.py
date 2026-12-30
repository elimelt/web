"""Every number about eviction that the note prints, and the data of its hint figure.

  python3 measure.py [why] [rules] [hints] [conversation]     # default: all; writes results/<part>.json

Shares are of prompt tokens, in the second half of a trace, after the first
half has filled the cache.
"""
import json, os, sys, time
import numpy as np
from replay import FADE, FIFO, GIVEN, HELD, HERE, LFU, LFU_KEPT, NEVER, PROTECT, Trace

FIGURE = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/cache-eviction/hint-dial/data.json")
SIZES = [32, 64, 128, 256, 512, 1024, 2048, 4096]  # GiB
WRONG = [0, 5, 10, 15, 20, 25, 30, 40, 50]  # percent of requests
FACTOR = [1, 2, 3, 10]
LAPSE = 300  # seconds
HALF = 300.0  # seconds in which a fading count halves
LIFT = 1e13  # puts a class of blocks above every clock value


def rules():
    out = {}
    for name, sizes in (("bailian-chat", (64, 256, 512, 1024)), ("bailian-api", (64, 256, 512, 1024)), ("bailian-coder", (64, 512)), ("bailian-thinking", (64, 512))):
        t = Trace(name)
        res = out[name] = {"gib": sizes}
        for label, rule, given in (("lru", GIVEN, None), ("lfu", LFU, None), ("lfu, counts kept", LFU_KEPT, None), ("protect", PROTECT, None), ("fifo", FIFO, None), ("best", GIVEN, t.best)):
            res[label] = [round(t.share(g, rule, given), 4) for g in sizes]
            print(name, label, res[label], flush=True)
        for half in (60.0, HALF, 1200.0):
            label = f"count, halved every {half:.0f} s"
            res[label] = [round(t.share(g, FADE, half=half), 4) for g in sizes]
            print(name, label, res[label], flush=True)
        # The order inside a prompt: beginning dropped first, or any order.
        rng = np.random.default_rng(0)
        res["lru, beginning first"] = [round(t.share(g, given=t.req * 8192.0 + t.off), 4) for g in sizes[:2]]
        res["lru, any order"] = [round(t.share(g, given=t.req * 8192.0 + rng.integers(0, 8192, len(t.off))), 4) for g in sizes[:2]]
        print(name, res["lru, beginning first"], res["lru, any order"], flush=True)
    return out


def lapsing(t, bit, seconds):
    """A yes counts as if the text had been used that many seconds later."""
    return t.t[t.req] + seconds * bit + t.clock * 1e-9


def hint_scores(t, seed):
    """Score of every access for each hint. The truth is about each block: is
    it used again, and when. An error belongs to a request, not to a block."""
    rng = np.random.default_rng(seed)
    n = len(t.t)
    u, z = rng.random(n), rng.normal(0, 1, n)
    now = t.t[t.req]
    for w in WRONG:
        bit = t.back ^ (u < w / 100)[t.req]
        yield "ranks", w, t.clock + LIFT * bit  # a yes goes only when nothing else is left
        yield "lapses", w, lapsing(t, bit, LAPSE)
    bad = (u < 0.2)[t.req]
    yield "ranks, only no is wrong", 20, t.clock + LIFT * (t.back & ~bad)
    yield "ranks, only yes is wrong", 20, t.clock + LIFT * (t.back | bad)
    for seconds in (60, 600, 1200):
        yield f"lapses after {seconds} s", 20, lapsing(t, t.back ^ bad, seconds)
    for f in FACTOR:
        # Off by a factor of f or more for one request in three (one standard deviation of the log).
        when = now + t.gap * np.exp(np.log(f) * z)[t.req]
        yield "when", f, np.where(t.back, LIFT - when * 1e6 - np.minimum(t.off, 8191), t.clock)


def hints():
    t = Trace("bailian-chat")
    out = {"gib": SIZES, "lru": [t.share(g) for g in SIZES], "best": [t.share(g, given=t.best) for g in SIZES]}
    print("lru", out["lru"], "best", out["best"], flush=True)
    for seed in (0, 1):
        for kind, level, score in hint_scores(t, seed):
            row = [t.share(g, given=score) for g in SIZES]
            out.setdefault(kind, {}).setdefault(str(level), []).append(row)
            print(seed, kind, level, [round(x, 3) for x in row], flush=True)
    os.makedirs(os.path.dirname(FIGURE), exist_ok=True)
    r = lambda row: [round(float(x), 4) for x in row]
    mean = lambda d: {k: r(np.mean(v, 0)) for k, v in d.items()}
    fig = dict(gib=SIZES, lru=r(out["lru"]), best=r(out["best"]), ranks=mean(out["ranks"]), lapses=mean(out["lapses"]))
    with open(FIGURE, "w") as f:
        json.dump(fig, f, separators=(",", ":"))
    return out


def conversation():
    """What a program can say: this conversation will go on. One bit for a whole prompt."""
    t = Trace("bailian-chat")
    goes_on = np.isfinite(t.continued())
    u = np.random.default_rng(0).random(len(t.t))
    out = {"gib": SIZES}
    for w in (0, 20):
        bit = (goes_on ^ (u < w / 100))[t.req]
        for label, rule, score in (("ranks", GIVEN, t.clock + LIFT * bit), ("lapses", GIVEN, lapsing(t, bit, LAPSE)), ("lapses, a yes stands", HELD, lapsing(t, bit, LAPSE))):
            row = out[f"{label}, {w}% wrong"] = [round(t.share(g, rule, score), 4) for g in SIZES]
            print(label, w, row, flush=True)
    return out


def why():
    out = {}
    for name in ("bailian-chat", "bailian-api"):
        t = Trace(name)
        res = out[name] = {}
        end = t.t[-1]
        # Ninety minutes in, what fills the cache, and is it used in the thirty that are left?
        at = int(np.searchsorted(t.t, end * 0.75))
        last = np.full(t.distinct, -1)
        upto = t.st[at + 1]
        last[t.b[:upto]] = np.arange(upto)
        for gib in (64, 256):
            for label, rule in (("lru", GIVEN), ("lfu", LFU)):
                snap = t.run(gib, rule, watch=at)[2].astype(bool)
                i = last[snap]
                idle = t.t[at] - t.t[t.req[i]]
                res[f"{label} {gib}"] = dict(never_again=float((~t.back[i]).mean()), idle_over_10_min=float((idle > 600).mean()), median_idle_s=float(np.median(idle)))
        # What counting does to a cache as time goes by, and how long LRU keeps text in each size.
        held = {}
        for minutes in (10, 20, 30, 45, 60, 90, 120):
            r = min(int(np.searchsorted(t.t, 60 * minutes)), len(t.t) - 1)
            n = t.run(256, LFU, watch=r)[2]
            n = n[n > 0]
            held[minutes] = dict(blocks=len(n), used_once=float((n == 1).mean()), used_twice=float((n == 2).mean()), median_uses=float(np.median(n)))
        res["counting, 256 GiB: held after m minutes"] = held
        res["lru keeps text for, seconds"] = {g: float((t.t[at] - t.t[t.req[last[t.run(g, watch=at)[2] > 0]]]).max()) for g in SIZES}
        res["prompts per second"] = float(len(t.t) / end)
        res["tokens per second"] = float(t.inp.sum() / end)
        # How LRU's memory is spent: until a hit, until a drop that comes too soon, or on text that never returns.
        for gib in (64, 256, 512):
            gone = t.run(gib)[1]
            drop = np.where(gone < NEVER, t.t[np.minimum(gone, len(t.t) - 1)], np.inf)
            back = t.t[t.req] + t.gap
            now = np.maximum(t.t[t.req], end / 2)
            held = np.maximum(0, np.minimum(np.minimum(drop, back), end) - now)
            hit = np.isfinite(back) & (gone >= t.nx)
            res[f"memory-seconds {gib}"] = {k: float(held[m].sum() / held.sum()) for k, m in (("ends in a hit", hit), ("returns after the drop", np.isfinite(back) & ~hit), ("never returns", ~np.isfinite(back)))}
        # How concentrated reuse is: the share of all reused blocks that comes from the most used ones.
        uses = np.sort(np.bincount(t.b))[::-1]
        res["share of reuse from the most used"] = {f"{g} GiB": float((uses[: g * 512] - 1).sum() / (uses - 1).sum()) for g in (1, 2, 8)}
        res["mean uses"] = float(uses.mean())
        by_use = {}
        order = np.lexsort((np.arange(len(t.b)), t.b))  # each block's accesses, in time
        nth = np.arange(len(t.b)) - np.repeat(np.concatenate([[0], np.cumsum(np.bincount(t.b))[:-1]]), np.bincount(t.b))
        n = np.empty(len(t.b), np.int64)
        n[order] = nth + 1
        early = t.t[t.req] < end - 1800
        for lo, hi in ((1, 1), (2, 2), (3, 5), (6, 20), (21, 100), (101, 1 << 40)):
            m = early & (n >= lo) & (n <= hi)
            by_use[f"{lo}-{hi}" if hi < 1 << 40 else f"{lo}+"] = dict(accesses=int(m.sum()), again_in_2_min=float((t.gap[m] < 120).mean()), again_in_30_min=float((t.gap[m] < 1800).mean()))
        res["used n times: used again"] = by_use
        if name == "bailian-chat":
            gap = t.continued()
            early = t.t < end - 3600
            g = gap[early]
            res["prompts"] = int(early.sum())
            res["continued within an hour"] = float((g <= 3600).mean())
            res["continued after 5 min, within an hour"] = float(((g > 300) & (g <= 3600)).mean())
            res["continued within 5 min"] = float((g <= 300).mean())
            res["median gap s"] = float(np.median(gap[np.isfinite(gap)]))
            res["silent for m minutes: writes in the next 5"] = {m: float(((g > 60 * m) & (g <= 60 * m + 300)).sum() / (g > 60 * m).sum()) for m in (0, 1, 2, 5, 10, 20, 30)}
            turn = t.tr["turn"][early]
            first = np.array([t.b[a + 44] if b - a >= 45 else -1 for a, b in zip(t.st[:-1], t.st[1:])])[t.tr["turn"] == 1]
            res["first prompts that share their first 720 tokens"] = float(np.bincount(first[first >= 0]).max() / len(first))
            res["by turn: continued within an hour"] = {str(k): [int(m.sum()), float((g[m] <= 3600).mean())] for k, m in ((1, turn == 1), (2, turn == 2), (3, turn == 3), ("4+", turn >= 4), ("10+", turn >= 10))}
        print(name, json.dumps(res, indent=1), flush=True)
    return out


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "results"), exist_ok=True)
    for part in sys.argv[1:] or ("why", "rules", "hints", "conversation"):
        t0 = time.time()
        res = globals()[part]()
        with open(os.path.join(HERE, "results", part + ".json"), "w") as f:
            json.dump(res, f, indent=1)
        print(part, f"{time.time() - t0:.0f} s", flush=True)
