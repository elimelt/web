"""Independent reference for the dff-sampler figure.

Simulates a positive edge-triggered D flip-flop on a fine time grid (four
ticks per waveform cell). At every rising edge it samples D at each tick of
[edge - t_setup, edge + t_hold) and calls the edge clean only if all samples
agree; Q takes the sampled value t_clk-to-Q after a clean edge and X after a
violated one. Slacks come from scanning D tick by tick for its nearest
changes. The figure's model instead works on the list of change boundaries.

    python3 dff_reference.py ../../../../quartz-site/plugins/mdx/test/dff-sampler.fixture.json
"""
import itertools
import json
import random
import sys

SUB = 4  # ticks per cell


def simulate(d, cfg):
    cells, step = cfg["cells"], cfg["step"]
    ticks = cells * SUB
    D = lambda t: d[min(max(t // SUB, 0), cells - 1)]
    q = [None] * ticks
    cur = cfg["q0"]
    edges = []
    updates = {}
    for e in cfg["edges"]:
        te = e * SUB
        window = [D(t) for t in range(te - cfg["setup"] * SUB, te + cfg["hold"] * SUB)]
        clean = all(v == window[0] for v in window)
        # nearest change at or before the edge: last tick t <= te with D(t) != D(t-1)
        last = None
        for t in range(te, 0, -1):
            if D(t) != D(t - 1):
                last = t
                break
        first = None
        for t in range(te, ticks):
            if t > 0 and D(t) != D(t - 1):
                first = t
                break
        su = None if last is None else (te - cfg["setup"] * SUB - last) * step / SUB
        ho = None if first is None else (first - te - cfg["hold"] * SUB) * step / SUB
        edges.append([su, ho, clean])
        updates[te + cfg["clkToQ"] * SUB] = D(te - 1) if clean else "X"
    for t in range(ticks):
        if t in updates:
            cur = updates[t]
        q[t] = cur
    qcells = [q[i * SUB + SUB // 2] for i in range(cells)]
    return "".join(str(v) for v in qcells), edges


def main(out):
    small = dict(cells=10, step=0.5, edges=[3, 8], setup=2, hold=1, clkToQ=2, q0=0)
    other = dict(cells=10, step=0.5, edges=[4, 8], setup=1, hold=2, clkToQ=1, q0=1)
    figure = dict(cells=46, step=0.5, edges=[4, 20, 36], setup=2, hold=1, clkToQ=2, q0=0)
    cases = []
    for bits in itertools.product((0, 1), repeat=small["cells"]):
        q, edges = simulate(list(bits), small)
        cases.append(["".join(map(str, bits)), q, edges])
    rng = random.Random(3)
    other_cases = []
    for _ in range(200):
        d = [rng.randint(0, 1) for _ in range(other["cells"])]
        q, edges = simulate(d, other)
        other_cases.append(["".join(map(str, d)), q, edges])
    fig_cases = []
    for _ in range(300):
        # runs of random length, so changes are sparse like a drawn waveform
        d, v = [], rng.randint(0, 1)
        while len(d) < figure["cells"]:
            d += [v] * rng.randint(1, 9)
            v ^= 1
        d = d[: figure["cells"]]
        q, edges = simulate(d, figure)
        fig_cases.append(["".join(map(str, d)), q, edges])
    with open(out, "w") as fh:
        fh.write('{"configs": ' + json.dumps([small, other, figure]) + ',\n"exhaustive": [\n')
        fh.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in cases))
        fh.write('\n],\n"other": [\n')
        fh.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in other_cases))
        fh.write('\n],\n"figure": [\n')
        fh.write(",\n".join(json.dumps(c, separators=(",", ":")) for c in fig_cases))
        fh.write("\n]}\n")
    print(len(cases), "exhaustive,", len(other_cases), "other,", len(fig_cases), "figure-sized")


if __name__ == "__main__":
    main(sys.argv[1])
