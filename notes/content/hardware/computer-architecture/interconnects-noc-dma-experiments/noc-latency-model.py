"""Cycle-level 2D mesh NoC simulator, dimension-order (XY) routing.

Single-flit packets; each router input port has a FIFO of BUFFER_DEPTH
flits, and a flit moves only if the downstream FIFO had a free slot at the
start of the cycle (backpressure, nothing is dropped). Each router output
has its own round-robin arbiter, as TLXbar instantiates one TLArbiter per
output. Uniform-random traffic: every node generates a packet toward a
uniformly random other node with Bernoulli probability `p` per cycle.
Generated packets wait in an unbounded source queue, and latency is
measured from generation, so it includes source queueing.

Run: python3 noc-latency-model.py           (table)
     python3 noc-latency-model.py --json    (per-seed results, the fixture
                                             that test/noc-mesh.test.mjs checks
                                             the figure's simulator against)
Deterministic given a fixed seed; three seeds per injection rate report
run-to-run spread. This is an independent implementation of the single-flit,
one-VC case of the NocMesh figure's model.
"""
import json
import random
import sys
from collections import deque

ROWS, COLS = 4, 4
N = ROWS * COLS
DIRS = ["N", "S", "E", "W"]
BUFFER_DEPTH = 4
WARMUP_CYCLES = 500
MEASURE_CYCLES = 3000


def coords(node):
    return divmod(node, COLS)


def node_id(r, c):
    return r * COLS + c


def neighbor(node, direction):
    r, c = coords(node)
    if direction == "N" and r > 0:
        return node_id(r - 1, c)
    if direction == "S" and r < ROWS - 1:
        return node_id(r + 1, c)
    if direction == "E" and c < COLS - 1:
        return node_id(r, c + 1)
    if direction == "W" and c > 0:
        return node_id(r, c - 1)
    return None


def xy_next_hop(cur, dst):
    """Dimension-order routing: fix X (column) first, then Y (row)."""
    if cur == dst:
        return "L"
    cr, cc = coords(cur)
    dr, dc = coords(dst)
    if cc < dc:
        return "E"
    if cc > dc:
        return "W"
    if cr < dr:
        return "S"
    return "N"


class Packet:
    __slots__ = ("dst", "birth")

    def __init__(self, dst, birth):
        self.dst = dst
        self.birth = birth


def simulate(injection_rate, seed):
    rng = random.Random(seed)
    # input_buf[node][port]: packets currently held at `node`, arrived via `port`
    # port in {"N","S","E","W","L"}; "L" = the node's unbounded source queue.
    input_buf = {n: {p: deque() for p in DIRS + ["L"]} for n in range(N)}
    # one round-robin pointer per (router, output)
    rr_state = {(n, o): 0 for n in range(N) for o in DIRS + ["EJECT"]}
    latencies = []
    delivered_measured = 0

    total_cycles = WARMUP_CYCLES + MEASURE_CYCLES
    for cycle in range(total_cycles):
        # Injection: Bernoulli(p) per node, uniform random destination != self.
        for n in range(N):
            if rng.random() < injection_rate:
                dst = rng.randrange(N - 1)
                if dst >= n:
                    dst += 1
                input_buf[n]["L"].append(Packet(dst, cycle))

        # Per-router output arbitration: each output direction (incl. local
        # eject) picks at most one winning input port this cycle, round-robin.
        moves = []  # (from_node, from_port, out_dir)
        for n in range(N):
            ports = DIRS + ["L"]
            for out_dir in DIRS + ["EJECT"]:
                candidates = [
                    p for p in ports
                    if input_buf[n][p] and _wants(input_buf[n][p][0], n, out_dir)
                ]
                if not candidates:
                    continue
                start = rr_state[(n, out_dir)]
                ordered = ports[start:] + ports[:start]
                winner = next(p for p in ordered if p in candidates)
                target = neighbor(n, out_dir) if out_dir != "EJECT" else None
                if out_dir == "EJECT" or (
                    target is not None
                    and len(input_buf[target][_opposite(out_dir)]) < BUFFER_DEPTH
                ):
                    moves.append((n, winner, out_dir))
                    rr_state[(n, out_dir)] = (ports.index(winner) + 1) % len(ports)

        for n, from_port, out_dir in moves:
            pkt = input_buf[n][from_port].popleft()
            if out_dir == "EJECT":
                if cycle >= WARMUP_CYCLES:
                    latencies.append(cycle - pkt.birth)
                    delivered_measured += 1
            else:
                target = neighbor(n, out_dir)
                input_buf[target][_opposite(out_dir)].append(pkt)

    avg_latency = sum(latencies) / len(latencies) if latencies else float("inf")
    throughput = delivered_measured / (MEASURE_CYCLES * N)  # packets/cycle/node
    backlog = sum(len(input_buf[n]["L"]) for n in range(N)) / N
    return avg_latency, throughput, backlog


def mean_hops():
    """Mean XY hop count over distinct pairs (2k/3 for a k x k mesh); the
    zero-load latency in this model, at one cycle per hop."""
    pairs = [(a, b) for a in range(N) for b in range(N) if a != b]
    dist = sum(abs(coords(a)[0] - coords(b)[0]) + abs(coords(a)[1] - coords(b)[1])
               for a, b in pairs)
    return dist / len(pairs)


def _wants(pkt, at_node, out_dir):
    hop = xy_next_hop(at_node, pkt.dst)
    return (out_dir == "EJECT" and hop == "L") or out_dir == hop


def _opposite(direction):
    return {"N": "S", "S": "N", "E": "W", "W": "E"}[direction]


RATES = [0.02, 0.10, 0.20, 0.30, 0.40, 0.45, 0.50, 0.55, 0.60, 0.70, 0.80]

if __name__ == "__main__" and "--json" in sys.argv:
    out = {"rows": ROWS, "cols": COLS, "buffer_depth": BUFFER_DEPTH,
           "warmup": WARMUP_CYCLES, "measure": MEASURE_CYCLES,
           "mean_hops": mean_hops(), "points": []}
    for p in RATES:
        for seed in (1, 2, 3):
            lat, thr, bl = simulate(p, seed)
            out["points"].append({"rate": p, "seed": seed, "latency": round(lat, 4),
                                  "throughput": round(thr, 5), "backlog": round(bl, 2)})
    print(json.dumps(out, indent=1))
elif __name__ == "__main__":
    print(f"{ROWS}x{COLS} mesh, XY routing, buffer depth {BUFFER_DEPTH}, "
          f"{MEASURE_CYCLES} measured cycles after {WARMUP_CYCLES} warmup")
    print(f"mean hop count (zero-load latency): {mean_hops():.3f} cycles\n")
    print(f"{'p (inj/node/cyc)':>16} | {'avg latency (cyc)':>20} | "
          f"{'throughput (pkt/node/cyc)':>26} | {'source backlog (pkt/node)':>25}")
    for p in RATES:
        results = [simulate(p, seed) for seed in (1, 2, 3)]
        cols = list(zip(*results))
        lat, thr, bl = (sorted(c) for c in cols)
        print(f"{p:>16.2f} | {lat[1]:>10.2f} ({lat[0]:.2f}-{lat[2]:.2f}) | "
              f"{thr[1]:>14.4f} ({thr[0]:.4f}-{thr[2]:.4f}) | "
              f"{bl[1]:>12.1f} ({bl[0]:.1f}-{bl[2]:.1f})")
