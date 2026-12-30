"""Data for the ReuseWindow figure: how long each token waited for its last use.

  python3 reuse_window.py        # about 2 minutes; writes the figure's data.json and traces/reuse-window.json

For every full block in the second half of a two-hour trace: the seconds since
the same block (and everything before it) was last in a prompt. From that
spread alone one can say how long a block lasts in an LRU cache. A cache of C
tokens holds what was used in the last T seconds, where T is the time in which
C different tokens go by. Tokens that differ from all others within s seconds
arrive at the rate m(s) = rate x (share whose last use is more than s ago), so
C = integral of m from 0 to T, and the share reused is the share left of T.
Both are compared here with a block-by-block replay of the LRU cache.
"""
import json, os
import numpy as np
from measure_traces import HERE, KIB_PER_TOKEN, hit_blocks, lru_distances
from traces import load

GIB = [2 ** k for k in range(3, 14)]
EDGES = np.concatenate([[0], np.round(10 ** (-1 + np.arange(50) / 10), 4)])  # 0, then 0.1 s to 7,943 s
FIGURE = os.path.join(HERE, "../../../../src/figures/ml/serving-systems/prefix-caching/reuse-window/data.json")


def last_use(tr):
    """For each block access, the index of the access before it to the same block, or -1."""
    b = tr["blocks"]
    order = np.argsort(b, kind="stable")
    same = b[order][1:] == b[order][:-1]
    before = np.full(len(b), -1)
    before[order[1:][same]] = order[:-1][same]
    return before


def window(ages, full, rate, tokens):
    """T for a cache of so many tokens, and the share of tokens last used within T. ages: sorted seconds, one per token share unit."""
    grid = np.concatenate([[0], np.logspace(-2, np.log10(7200), 4000)])
    within = np.searchsorted(ages, grid, side="right") * full[1]
    m = rate * (full[0] - within)
    room = np.concatenate([[0], np.cumsum((m[1:] + m[:-1]) / 2 * np.diff(grid))])
    if tokens >= room[-1]:
        return None, float(within[-1])
    T = float(np.interp(tokens, room, grid))
    return T, float(np.interp(T, grid, within))


figure, results = dict(gib=GIB, edges=EDGES.tolist(), traces=[]), {}
for name in ("bailian-chat", "bailian-coder", "bailian-api"):
    tr = load(name)
    size, start, t, inp = tr["size"], tr["start"], tr["t"], tr["inp"]
    req = np.repeat(np.arange(len(t)), np.diff(start))
    before = last_use(tr)
    warm = t >= t[-1] / 2
    tokens, rate = int(inp[warm].sum()), float(inp[warm].sum() / (t[-1] / 2))
    now = warm[req]
    again = now & (before >= 0)
    age = t[req] - t[req[before]]
    unit = size / tokens  # share of the prompt tokens in one block
    share = np.histogram(age[again], EDGES)[0] * unit
    full = float(now.sum() * unit)
    assert abs(share.sum() - again.sum() * unit) < 1e-9
    dist = lru_distances(tr["blocks"], start, tr["distinct"])
    sizes, ages = {}, np.sort(age[again])
    for g in GIB:
        room = g * 2 ** 20 // KIB_PER_TOKEN
        replay = float(hit_blocks(dist, start, inp, size, room // size)[warm].sum() * unit)
        T, guess = window(ages, (full, unit), rate, room)
        sizes[g] = dict(replayed=replay, window_s=T, share_within_window=guess)
        print(f"{name:14} {g:5} GiB  replayed {replay:.4f}  window {guess:.4f}  T {T and round(T, 1)}")
    # Whose text is it? The same conversation's earlier prompt, or another's. The API trace links no requests to each other.
    index = {c: i for i, c in enumerate(tr["chat"])}
    root = np.arange(len(t))
    for r, p in enumerate(tr["parent"]):
        j = index.get(p, -1) if p >= 0 else -1
        if 0 <= j < r:
            root[r] = root[j]
    own = root[req] == root[req[before]]
    who = {}
    for label, m in (("same_conversation", again & own), ("another", again & ~own)) if (tr["parent"] >= 0).any() else ():
        q = np.percentile(age[m], [10, 25, 50, 75, 90])
        who[label] = dict(share=float(m.sum() * unit), age_s=dict(zip((10, 25, 50, 75, 90), q.round(2).tolist())),
                          by_bin=(np.histogram(age[m], EDGES)[0] * unit).round(5).tolist())
        print("   ", label, round(who[label]["share"], 3), who[label]["age_s"])
    results[name] = dict(tokens_per_s=rate, full_blocks=full, reused_ever=float(share.sum()), sizes=sizes, last_used_by=who)
    figure["traces"].append(dict(name=name, rate=round(rate), full=round(full, 4), share=share.round(5).tolist(),
                                 replayed=[round(sizes[g]["replayed"], 4) for g in GIB], lasts=[sizes[g]["window_s"] and round(sizes[g]["window_s"], 2) for g in GIB]))
gap = max(abs(s["replayed"] - s["share_within_window"]) for r in results.values() for s in r["sizes"].values())
print(f"largest difference between window and replay: {gap * 100:.2f} points")
results["largest_difference"] = gap
with open(os.path.join(HERE, "traces/reuse-window.json"), "w") as f:
    json.dump(results, f, indent=1)
os.makedirs(os.path.dirname(FIGURE), exist_ok=True)
with open(FIGURE, "w") as f:
    json.dump(figure, f, separators=(",", ":"))
