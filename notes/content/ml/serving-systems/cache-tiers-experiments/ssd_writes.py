"""What an SSD behind host memory would be asked to write, and what each write earns. Counts only, no timing.

  TRACE_DIR=... python ssd_writes.py [trace ...]      # writes ssd_writes.json

A trace runs through one LRU cache of 64 or 512 GiB (128 KiB of K,V a token,
Llama-3-8B). A block that is dropped may be written to an SSD that never fills.
Three rules for which: every block, or only blocks that prompts have used at
least two or three times by then. A block is written once. The SSD serves a
later use if the block was written before and is no longer in memory, and if
everything in front of it in the prompt is found too.
"""
import json
import os
import sys
import numpy as np
from numba import njit

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "../prefix-caching-experiments"))
from traces import load  # noqa: E402


@njit(cache=True)
def replay(blocks, start, inp, size, distinct, cap, uses):
    """Tokens found in memory and on SSD, blocks written, blocks ever read back."""
    n = len(blocks)
    last = np.full(distinct, -1, np.int64)  # queue position while in memory, else -1
    count = np.zeros(distinct, np.int64)
    on_ssd = np.zeros(distinct, np.uint8)
    back = np.zeros(distinct, np.uint8)
    queue = np.empty(n, np.int64)
    head = tail = live = written = memory = ssd = 0
    for r in range(len(start) - 1):
        a, b = start[r], start[r + 1]
        for i in range(a, min(b, a + (inp[r] - 1) // size)):  # the last token always runs
            x = blocks[i]
            if last[x] >= 0:
                memory += size
            elif on_ssd[x]:
                ssd += size
                back[x] = 1
            else:
                break
        for i in range(b - 1, a - 1, -1):  # the end of a prompt is dropped first
            x = blocks[i]
            live += last[x] < 0
            count[x] += 1
            last[x] = tail
            queue[tail] = x
            tail += 1
        while live > cap:
            x = queue[head]
            if last[x] == head:
                last[x] = -1
                live -= 1
                if count[x] >= uses and not on_ssd[x]:
                    on_ssd[x] = 1
                    written += 1
            head += 1
    return memory, ssd, written, back.sum()


if __name__ == "__main__":
    out = {}
    for name in sys.argv[1:] or ["bailian-chat", "bailian-api", "bailian-coder"]:
        tr = load(name)
        tokens, days = int(tr["inp"].sum()), float(tr["t"][-1] - tr["t"][0]) / 86400
        block = tr["size"] * 128 * 1024
        for gib in (64, 512):
            for uses in (1, 2, 3):
                m, s, w, k = replay(tr["blocks"], tr["start"], tr["inp"], tr["size"], tr["distinct"], gib * 2**30 // block, uses)
                row = dict(memory=m / tokens, ssd=s / tokens, written_tb=w * block / 1e12, tb_per_day=w * block / 1e12 / days,
                           read_back=float(k / w), tokens_served_per_token_written=s / (w * tr["size"]))
                out[f"{name} {gib} GiB, used {uses}+ times"] = row
                print(name, gib, uses, {a: round(float(b), 3) for a, b in row.items()}, flush=True)
        out[f"{name} prompt tokens"] = tokens
    with open(os.path.join(HERE, "ssd_writes.json"), "w") as f:
        json.dump(out, f, indent=1)
