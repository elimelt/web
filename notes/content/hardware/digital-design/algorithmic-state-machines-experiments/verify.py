"""Simulate the Yosys gate-level netlists of gcd.sv and gcd_bin.sv for every
pair 1 <= x, y < 2^W and compare each cycle with the reference models in ref.py.

Usage: python verify.py OUTDIR [W]
Needs yowasp-yosys and numpy. Writes OUTDIR/verify.json (summary and per-pair
latencies) and OUTDIR/fixtures.json (netlist traces for a few pairs).
"""
import json, math, os, subprocess, sys
import numpy as np
from netsim import Netlist
import ref

HERE = os.path.dirname(os.path.abspath(__file__))
DESIGNS = {
    "subtractive": ("gcd", "gcd.sv", ref.subtractive,
                    ["load", "sub_a", "sub_b", "ready"], ["a", "b"]),
    "binary": ("gcdb", "gcd_bin.sv", ref.binary,
               ["load", "half_ab", "half_a", "half_b", "sub_a", "sub_b", "dbl", "ready"],
               ["a", "b", "k"]),
}
FIXTURE_PAIRS = [(12, 18), (21, 35), (96, 60), (1, 255), (255, 1), (144, 216)]


def synth(top, src, W, out):
    js = os.path.join(out, f"{top}{W}.json")
    script = (f"read_verilog -sv {src}; hierarchy -top {top} -chparam W {W}; proc; "
              f"setattr -set keep 1 w:*; synth -flatten -nofsm -top {top}; "
              f"dfflegalize -cell $_DFF_P_ x; opt_clean; write_json {js}")
    subprocess.run(["yowasp-yosys", "-q", "-p", script], check=True, cwd=HERE)
    return js


def main():
    out = os.path.abspath(sys.argv[1])
    W = int(sys.argv[2]) if len(sys.argv) > 2 else 8
    os.makedirs(out, exist_ok=True)
    n = 1 << W
    xs, ys = np.meshgrid(np.arange(1, n), np.arange(1, n), indexing="ij")
    xs, ys = xs.ravel(), ys.ravel()
    lanes = len(xs)
    summary, fixtures = {}, {}
    for name, (top, src, model, ctrl, regs) in DESIGNS.items():
        net = Netlist(synth(top, src, W, out), top)
        net.reset_state(lanes)
        # one reset cycle
        nets = net.eval({"reset": 1, "start": 0, "x": 0, "y": 0})
        net.clock(nets)
        refs = [model(int(x), int(y), W) for x, y in zip(xs, ys)]
        lat_ref = np.array([ref.latency(t) for t in refs])
        maxc = int(lat_ref.max()) + 1
        done = np.zeros(lanes, bool)
        lat_net = np.full(lanes, -1)
        mismatches = 0
        compared = 0
        traces = {p: [] for p in FIXTURE_PAIRS}
        idx = {(int(x), int(y)): i for i, (x, y) in enumerate(zip(xs, ys))}
        for cyc in range(maxc):
            nets = net.eval({"reset": 0, "start": 1 if cyc == 0 else 0, "x": xs, "y": ys})
            vals = {s: net.value(nets, s) for s in ctrl}
            vals["state"] = net.value(nets, "c_unit.ps")
            for r in regs:
                vals[r] = net.value(nets, "d_unit." + r)
            # compare live lanes with the reference
            for i in np.nonzero(~done)[0]:
                rc = refs[i][cyc]
                for s, v in vals.items():
                    if s in ("a", "b", "k") and cyc == 0:
                        continue  # registers hold reset/previous contents
                    compared += 1
                    if int(v[i]) != rc[s]:
                        mismatches += 1
            for p in FIXTURE_PAIRS:
                i = idx.get(p)
                if i is not None and not done[i]:
                    traces[p].append({s: int(v[i]) for s, v in vals.items()})
            newly = (~done) & (vals["ready"] == 1) & (cyc > 0)
            lat_net[newly] = cyc
            done |= newly
            net.clock(nets)
            if done.all():
                break
        result = net.value(nets, "result")
        g = np.array([math.gcd(int(x), int(y)) for x, y in zip(xs, ys)])
        summary[name] = dict(
            W=W, pairs=lanes, compared_signal_cycles=compared, mismatched_signal_cycles=int(mismatches),
            result_errors=int((result != g).sum()),
            latency_equal_ref=bool((lat_net == lat_ref).all()),
            latency_mean=float(lat_net.mean()), latency_max=int(lat_net.max()),
            argmax=[int(xs[lat_net.argmax()]), int(ys[lat_net.argmax()])],
            latency_median=float(np.median(lat_net)),
            latency_p99=float(np.percentile(lat_net, 99)),
        )
        fixtures[name] = [{"x": p[0], "y": p[1], "trace": traces[p]} for p in FIXTURE_PAIRS]
        print(name, summary[name], flush=True)
    json.dump(summary, open(os.path.join(out, "verify.json"), "w"), indent=1)
    json.dump(fixtures, open(os.path.join(out, "fixtures.json"), "w"))


if __name__ == "__main__":
    main()
