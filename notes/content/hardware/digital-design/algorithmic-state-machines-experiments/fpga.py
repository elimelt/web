"""Synthesize gcd.sv and gcd_bin.sv for an iCE40 HX8K with YoWASP Yosys and
place and route them with nextpnr over several seeds; record logic cells,
cell types, and nextpnr's post-route Fmax.

Usage: python fpga.py OUTDIR   (yowasp-yosys and yowasp-nextpnr-ice40 on PATH)
Writes OUTDIR/fpga.jsonl, one line per (design, W, seed).
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
SEEDS = [1, 2, 3, 4, 5]
FREQ = 200
DESIGNS = [("subtractive", "gcd", "gcd.sv"), ("binary", "gcdb", "gcd_bin.sv")]
WIDTHS = [8, 16, 32]


def synth(name, top, src, W):
    js = os.path.join(OUT, "work", f"{name}_{W}.json")
    st = js.replace(".json", ".stat.txt")
    subprocess.run(
        ["yowasp-yosys", "-q", "-p",
         f"read_verilog -sv {os.path.join(HERE, src)}; hierarchy -top {top} -chparam W {W}; "
         f"synth_ice40 -top {top} -json {js}; tee -q -o {st} stat"],
        check=True)
    cells = {t: int(n) for n, t in re.findall(r"^\s+(\d+)\s+(SB_\w+)\s*$", open(st).read(), re.M)}
    return js, cells


def pnr(js, seed):
    rep = js.replace(".json", f"_s{seed}.rep.json")
    p = subprocess.run(["yowasp-nextpnr-ice40", "--hx8k", "--package", "ct256",
                        "--json", js, "--seed", str(seed), "--freq", str(FREQ),
                        "--timing-allow-fail", "--report", rep],
                       capture_output=True, text=True)
    log = p.stdout + p.stderr
    fm = [float(x) for x in re.findall(r"Max frequency for clock '[^']*': ([0-9.]+) MHz", log)]
    r = json.load(open(rep))
    cp = next(c for c in r["critical_paths"]
              if c["from"].startswith("posedge") and c["to"].startswith("posedge"))
    lut_levels = sum(1 for e in cp["path"] if e["type"] == "logic" and e["to"]["port"] == "O")
    carry = sum(1 for e in cp["path"] if e["type"] == "logic" and e["to"]["port"] == "COUT")
    os.remove(rep)
    return {"fmax_route": fm[-1], "path_ns": round(sum(e["delay"] for e in cp["path"]), 3),
            "lut_levels": lut_levels, "carry_hops": carry,
            "lcs": r["utilization"]["ICESTORM_LC"]["used"]}


def main():
    os.makedirs(os.path.join(OUT, "work"), exist_ok=True)
    jobs = []
    for name, top, src in DESIGNS:
        for W in WIDTHS:
            js, cells = synth(name, top, src, W)
            jobs += [(name, W, js, cells, s) for s in SEEDS]

    def go(j):
        name, W, js, cells, s = j
        return {"design": name, "W": W, "seed": s, "cells": cells, **pnr(js, s)}

    with ThreadPoolExecutor(2) as ex, open(os.path.join(OUT, "fpga.jsonl"), "w") as f:
        for row in ex.map(go, jobs):
            f.write(json.dumps(row) + "\n"); f.flush()
            print(row["design"], row["W"], row["seed"], row["fmax_route"], row["lcs"], row["cells"], flush=True)


if __name__ == "__main__":
    main()
