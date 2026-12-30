"""Many prompts, one wire. A simulation: no GPU, no network.

Prompts from the Mooncake conversation trace are read by P prefill servers,
which all send K,V into the one link of a decode server. The link carries one
piece at a time, first come, first served. A prompt is sent either whole, when
it has been read, or in one piece per layer, as the layers finish.

    python shared_wire.py TRACE_FILE     # conversation_trace.jsonl

writes shared_wire.json, the figure's data.json, and prints a summary.
"""

import json
import sys
from pathlib import Path

import numpy as np

SERVERS, SERVERS_BUSY, LAYERS = 8, 0.7, 32
KV_BYTES = 144 * 1024  # per token, Qwen3-8B
SHARES = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.76, 0.8, 0.85, 0.9, 0.95]

FIGURE = Path(__file__).resolve().parents[4] / "src/figures/ml/serving-systems/cache-transfer/shared-wire"


def arrivals(stamp, kind, rng):
    """The trace stamps arrivals in groups 3 s apart. "even" spreads each
    group over the 3 s before the next one, in order."""
    if kind == "grouped":
        return stamp.copy()
    if kind == "poisson":
        return np.sort(rng.uniform(0, stamp[-1] + 3, len(stamp)))
    group = np.round(stamp / 3).astype(int)
    out = np.empty(len(stamp))
    for g in np.unique(group):
        i = np.flatnonzero(group == g)
        out[i] = 3 * g + 3 * (np.arange(len(i)) + 0.5) / len(i)
    return out


def prefill(t, seconds, servers):
    """Start of each prefill: next free server, in order of arrival."""
    free = np.zeros(servers)
    start = np.empty(len(t))
    for i in range(len(t)):
        s = free.argmin()
        start[i] = max(t[i], free[s])
        free[s] = start[i] + seconds[i]
    return start


def link(ready, seconds):
    """End of each piece on a link that serves pieces in order of `ready`."""
    order = np.argsort(ready, kind="stable")
    r, s = ready[order], seconds[order]
    done = np.cumsum(s)
    end = np.empty(len(ready))
    end[order] = done + np.maximum.accumulate(r - (done - s))
    return end


def added_wait(start, compute, wire, layers):
    """Seconds between the end of a prompt's prefill and its last byte."""
    n = len(start)
    if layers == 1:
        return link(start + compute, wire) - (start + compute)
    part = np.arange(1, layers + 1) / layers
    ready = (start[:, None] + compute[:, None] * part).ravel()
    end = link(ready, np.repeat(wire / layers, layers)).reshape(n, layers)
    return end[:, -1] - (start + compute)


def run(stamp, tokens, kind, servers=SERVERS, busy=SERVERS_BUSY, seed=0, shares=SHARES):
    t = arrivals(stamp, kind, np.random.default_rng(seed))
    span = stamp[-1] + 3
    compute = tokens * (servers * busy * span / tokens.sum())
    start = prefill(t, compute, servers)
    rows = []
    for share in shares:
        wire = tokens * (share * span / tokens.sum())
        whole = added_wait(start, compute, wire, 1)
        layer = added_wait(start, compute, wire, LAYERS)
        rows.append({
            "busy": share,
            "speed": round(float(compute.sum() / wire.sum()), 2),
            "whole": round(float(whole.mean()), 3),
            "layer": round(float(layer.mean()), 3),
            "whole_alone": round(float(wire.mean()), 3),
            "layer_alone": round(float(wire.mean() / LAYERS), 3),
            "whole_p99": round(float(np.percentile(whole, 99)), 1),
            "layer_p99": round(float(np.percentile(layer, 99)), 1),
        })
    return {"arrivals": kind, "servers": servers, "layers": LAYERS,
            "mean_prefill": round(float(compute.mean()), 2), "rows": rows}


def repeated(trace):
    """Share of the trace's 512-token blocks that repeat the start of an
    earlier prompt, if nothing is ever thrown away."""
    seen, hits, blocks = set(), 0, 0
    for r in trace:
        ids = r["hash_ids"]
        blocks += len(ids)
        hits += next((i for i, h in enumerate(ids) if h not in seen), len(ids))
        seen.update(ids)
    return hits / blocks


def main():
    trace = [json.loads(line) for line in open(sys.argv[1])]
    stamp = np.array([r["timestamp"] for r in trace]) / 1000
    tokens = np.array([r["input_length"] for r in trace], float)
    short = {str(c): [round(float((tokens < c).mean()), 3),
                      round(float(tokens[tokens < c].sum() / tokens.sum()), 3)]
             for c in (2000, 4000, 8000, 19400)}
    out = {"requests": len(tokens), "mean_tokens": round(float(tokens.mean())),
           "gigabits": round(float(tokens.sum()) * KV_BYTES * 8 / (stamp[-1] + 3) / 1e9, 2),
           "repeated": round(repeated(trace), 3), "shorter_than": short,
           "even": run(stamp, tokens, "even"),
           "grouped": run(stamp, tokens, "grouped"),
           "poisson": run(stamp, tokens, "poisson"),
           "even_2_servers": run(stamp, tokens, "even", servers=2),
           "even_half_busy": run(stamp, tokens, "even", busy=0.5)}
    # From one share of the wire: send by layer, or send a fifth fewer bytes.
    out["fifth_fewer"] = []
    for share in (0.75, 0.8, 0.85, 0.9, 0.95):
        now, less = run(stamp, tokens, "even", shares=[share, 0.8 * share])["rows"]
        out["fifth_fewer"].append({"busy": share, "whole": now["whole"],
                                   "by_layer": now["layer"], "fewer_bytes": less["whole"],
                                   "both": less["layer"]})
    card = out["gigabits"] / 100  # how busy one 100 Gb/s card would be
    out["one_card"] = run(stamp, tokens, "even", shares=[card])["rows"][0]
    seeds = [run(stamp, tokens, "poisson", seed=s, shares=[0.95])["rows"][0] for s in range(12)]
    out["poisson_95_seeds"] = [[r["whole"], r["layer"]] for r in seeds]
    here = Path(__file__).parent
    (here / "shared_wire.json").write_text(json.dumps(out, indent=1) + "\n")
    if FIGURE.is_dir():
        shown = {"requests": len(tokens), "full": SERVERS_BUSY, "gigabits": out["gigabits"],
                 "rows": out["even"]["rows"]}
        (FIGURE / "data.json").write_text(json.dumps(shown, indent=1) + "\n")
    print(out["requests"], "requests; share of requests and tokens under a length:", short)
    for name in ("even", "grouped", "poisson", "even_2_servers", "even_half_busy"):
        r = out[name]
        print(f"\n{name}: mean prefill {r['mean_prefill']} s")
        print(" busy  speed | whole  layer | alone: whole  layer | p99: whole layer")
        for x in r["rows"]:
            print(f"{x['busy']:5.0%} {x['speed']:5.1f}x | {x['whole']:5.2f}  {x['layer']:5.2f} |"
                  f" {x['whole_alone']:12.2f}  {x['layer_alone']:5.3f} | {x['whole_p99']:10.1f} {x['layer_p99']:5.1f}")
    print(f"\n{out['gigabits']} Gb/s of K,V on average; {out['repeated']:.1%} of blocks repeat a start; one card:", out["one_card"])
    print("\nbusy: whole | by layer | a fifth fewer bytes: whole | by layer")
    for x in out["fifth_fewer"]:
        print(f"{x['busy']:.0%}: {x['whole']:.2f} | {x['by_layer']:.2f} | {x['fewer_bytes']:.2f} | {x['both']:.3f}")
    late = [b for _, b in out["poisson_95_seeds"]]
    saved = [a - b for a, b in out["poisson_95_seeds"]]
    print(f"random arrivals at 95%, 12 seeds: {min(late):.1f} to {max(late):.1f} s by layer,"
          f" {min(saved):.1f} to {max(saved):.1f} s less than whole")


if __name__ == "__main__":
    main()
