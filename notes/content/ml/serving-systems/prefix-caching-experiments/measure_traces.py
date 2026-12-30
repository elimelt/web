"""How much of each trace's prompt text a prefix cache could reuse, and with how much memory.

  python3 measure_traces.py [trace ...]     # default: all seven; writes traces/<name>.json

Block names stand for a block and everything before it, so a request's hit is
its longest leading run of names already in the cache. Only full blocks count
and at least one prompt token is always computed.
"""
import json, os, sys, time
import numpy as np
from numba import njit
from traces import TRACES, load

HERE = os.path.dirname(os.path.abspath(__file__))
KIB_PER_TOKEN = 128  # Llama-3-8B, BF16


@njit(cache=True)
def lru_distances(blocks, start, distinct):
    """For each block access: distinct blocks touched since its last use, itself included (0: first use).

    Within a request blocks are touched from the last to the first, so a block's
    parent is always more recent than the block and the cache stays a set of
    whole prefixes. A block is a hit in an LRU cache of C blocks iff 0 < d <= C.
    The distance is taken against the state before the request arrives.
    """
    n = len(blocks)
    tree = np.zeros(n + 1, np.int64)
    last = np.full(distinct, -1, np.int64)
    dist = np.zeros(n, np.int64)
    clock = 0
    live = 0
    for r in range(len(start) - 1):
        a, b = start[r], start[r + 1]
        for i in range(a, b):
            p = last[blocks[i]]
            if p >= 0:
                s, j = 0, p  # live marks strictly before p
                while j > 0:
                    s += tree[j]
                    j -= j & -j
                dist[i] = live - s
        for i in range(b - 1, a - 1, -1):
            x = blocks[i]
            p = last[x]
            if p >= 0:
                j = p + 1
                while j <= n:
                    tree[j] -= 1
                    j += j & -j
            else:
                live += 1
            j = clock + 1
            while j <= n:
                tree[j] += 1
                j += j & -j
            last[x] = clock
            clock += 1
    return dist


@njit(cache=True)
def hit_blocks(dist, start, inp, size, cap):
    """Leading blocks found by each request in an LRU cache of cap blocks."""
    out = np.zeros(len(start) - 1, np.int64)
    for r in range(len(out)):
        k = 0
        for i in range(start[r], start[r + 1]):
            if dist[i] == 0 or dist[i] > cap:
                break
            k += 1
        out[r] = min(k, (inp[r] - 1) // size)
    return out


@njit(cache=True)
def coarse_hits(blocks, start, inp, size, group, distinct):
    """Unlimited cache with blocks of size*group tokens: a hit is a multiple of group."""
    seen = np.zeros(distinct, np.uint8)
    total = 0
    for r in range(len(start) - 1):
        a, b = start[r], start[r + 1]
        k = 0
        i = a + group - 1
        while i < b and seen[blocks[i]]:
            k += group
            i += group
        top = (inp[r] - 1) // (size * group) * group
        total += min(k, top) * size
        i = a + group - 1
        while i < b:
            seen[blocks[i]] = 1
            i += group
    return total


@njit(cache=True)
def source_age(blocks, start, t, distinct):
    """Per request with a hit: seconds since the deepest reused block was last in a prompt."""
    last = np.full(distinct, -1.0)
    age = np.full(len(start) - 1, -1.0)
    for r in range(len(start) - 1):
        k = -1
        for i in range(start[r], start[r + 1]):
            if last[blocks[i]] < 0:
                break
            k = i
        if k >= 0:
            age[r] = t[r] - last[blocks[k]]
        for i in range(start[r], start[r + 1]):
            last[blocks[i]] = t[r]
    return age


def lifetime(tr, dist, cap, warm):
    """Seconds since last use at which half the blocks are still in an LRU cache of cap blocks."""
    n = len(tr["blocks"])
    when = np.repeat(tr["t"], np.diff(tr["start"]))
    order = np.lexsort((np.arange(n), tr["blocks"]))
    again = tr["blocks"][order][1:] == tr["blocks"][order][:-1]
    here, before = order[1:][again], order[:-1][again]
    use = np.repeat(warm, np.diff(tr["start"]))[here]
    age = (when[here] - when[before])[use]
    held = dist[here][use] <= cap
    edge = np.arange(0, age.max() + 5, 5)
    for lo, hi in zip(edge, edge[1:]):
        k = (age >= lo) & (age < hi)
        if k.sum() > 100 and held[k].mean() < 0.5:
            return float((lo + hi) / 2)


def common_opening(tr):
    """The opening that most prompts share: how many tokens of it, and what share of requests start with it."""
    b, s, size = tr["blocks"], tr["start"], tr["size"]
    share = lambda k: np.bincount(b[s[:-1][np.diff(s) >= k] + k - 1]).max() / (len(s) - 1)
    k0 = max(1, 128 // size)  # skip the few tokens that any two prompts share
    k = k0
    while share(k + 1) > 0.95 * share(k0):
        k += 1
    return dict(tokens=k * size, share_of_requests=float(share(k)))


def summary(tr):
    size, tokens = tr["size"], int(tr["inp"].sum())
    dist = lru_distances(tr["blocks"], tr["start"], tr["distinct"])
    inf = 1 << 60
    hits = hit_blocks(dist, tr["start"], tr["inp"], size, inf) * size
    warm = tr["t"] >= tr["t"][-1] / 2
    caps = [2 ** k for k in range(3, 14)]  # GiB
    lru = {}
    for g in caps:
        h = hit_blocks(dist, tr["start"], tr["inp"], size, g * 2 ** 20 // (KIB_PER_TOKEN * size)) * size
        lru[g] = dict(all=h.sum() / tokens, second_half=h[warm].sum() / tr["inp"][warm].sum())
    age = source_age(tr["blocks"], tr["start"], tr["t"], tr["distinct"])
    a = age[age >= 0]
    res = dict(
        trace=tr["name"], block_tokens=size, requests=len(tr["inp"]), hours=float(tr["t"][-1] - tr["t"][0]) / 3600,
        mean_prompt=float(tr["inp"].mean()), median_prompt=float(np.median(tr["inp"])), mean_output=float(tr["out"].mean()),
        ids_under_two_parents=tr["ids_under_two_parents"],
        distinct_full_blocks=tr["distinct"], distinct_tib=tr["distinct"] * size * KIB_PER_TOKEN / 2 ** 30,
        ceiling=hits.sum() / tokens, ceiling_second_half=hits[warm].sum() / tr["inp"][warm].sum(),
        requests_with_hit=float((hits > 0).mean()), median_request_hit=float(np.median(hits / tr["inp"])),
        lru_gib=lru,
        by_block_tokens={size * g: coarse_hits(tr["blocks"], tr["start"], tr["inp"], size, g, tr["distinct"]) / tokens for g in ([1, 2, 4, 8, 16, 32, 64, 128] if size == 16 else [1, 2, 4])},
        reuse_age_s={q: float(np.percentile(a, q)) for q in (10, 50, 80, 90, 99)},
    )
    res["tokens_per_s_second_half"] = float(tr["inp"][warm].sum() / (tr["t"][-1] / 2))
    res["answer_tokens_per_s_second_half"] = float(tr["out"][warm].sum() / (tr["t"][-1] / 2))
    res["half_life_64_gib_s"] = lifetime(tr, dist, 64 * 2 ** 20 // (KIB_PER_TOKEN * size), warm)
    res["common_opening"] = common_opening(tr)
    # Reuse of a parent turn's own prompt, against anything longer or from elsewhere.
    if (tr["parent"] >= 0).any():
        index = {c: i for i, c in enumerate(tr["chat"])}
        own = np.zeros(len(tr["inp"]), np.int64)
        lost = np.zeros(len(tr["inp"]))
        for r, p in enumerate(tr["parent"]):
            j = index.get(p, -1) if p >= 0 else -1
            if j < 0:
                continue
            x, y = tr["blocks"][tr["start"][r]:tr["start"][r + 1]], tr["blocks"][tr["start"][j]:tr["start"][j + 1]]
            m = min(len(x), len(y))
            d = np.nonzero(x[:m] != y[:m])[0]
            own[r] = (d[0] if len(d) else m) * size
            if not len(d) and len(x) > m:  # the prompt continues the parent's: its answer could be cached too
                lost[r] = max(0, min(tr["inp"][r] - 1, tr["inp"][j] + tr["out"][j]) // size * size - max(hits[r], own[r]))
        fu = tr["parent"] >= 0
        res["follow_ups"] = dict(share_of_requests=float(fu.mean()), share_of_prompt_tokens=float(tr["inp"][fu].sum() / tokens),
                                 hit=float(hits[fu].sum() / tr["inp"][fu].sum()), first_turn_hit=float(hits[~fu].sum() / tr["inp"][~fu].sum()),
                                 extra_if_answers_cached=float(lost.sum() / tokens),
                                 extra_if_answers_cached_second_half=float(lost[warm].sum() / tr["inp"][warm].sum()))
        # The second hour, by turn: what more memory does for each.
        turn = {}
        for g in caps:
            h = hit_blocks(dist, tr["start"], tr["inp"], size, g * 2 ** 20 // (KIB_PER_TOKEN * size)) * size
            turn[g] = {k: float(h[warm & m].sum() / tr["inp"][warm & m].sum()) for k, m in (("first", ~fu), ("later", fu))}
        gaps = [tr["t"][r] - tr["t"][index[p]] for r, p in enumerate(tr["parent"]) if p >= 0 and p in index]
        res["follow_ups"].update(second_half_lru_gib=turn, median_gap_s=float(np.median(gaps)))
    return res, dist, hits


if __name__ == "__main__":
    os.makedirs(os.path.join(HERE, "traces"), exist_ok=True)
    for name in sys.argv[1:] or TRACES:
        t0 = time.time()
        res, _, _ = summary(load(name))
        with open(os.path.join(HERE, "traces", name + ".json"), "w") as f:
            json.dump(res, f, indent=1)
        print(name, f"{time.time() - t0:.0f}s", json.dumps(res))
