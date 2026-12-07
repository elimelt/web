"""Synthesize and place-and-route small designs for iCE40 HX8K with YoWASP
Yosys and nextpnr, over several placement seeds, and record nextpnr's static
timing results (post-placement and post-routing Fmax, critical-path makeup).

Usage: python run.py OUTDIR   (yowasp-yosys and yowasp-nextpnr-ice40 on PATH)
Writes OUTDIR/results.jsonl, one line per (design, width, seed).
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
SEEDS = [1, 2, 3, 4, 5]
FREQ = 250  # MHz target given to the timing-driven placer and router
CONFIGS = (
    [("counter", W, "counter.v", {"W": W}, "") for W in (4, 8, 16, 32, 64, 128)]
    + [(name, W, "adders.v", {"W": W, "KIND": k}, flags)
       for W in (8, 16, 32, 64)
       for name, k, flags in (("plus_carry", 0, ""), ("plus_nocarry", 0, "-nocarry"),
                              ("ripple_lut", 1, "-nocarry"), ("kogge_stone", 2, "-nocarry"))]
)

def synth(name, W, src, params, flags):
    tag = f"{name}_{W}"
    js = os.path.join(OUT, "work", tag + ".json")
    if not os.path.exists(js):
        ch = " ".join(f"-set {k} {v}" for k, v in params.items())
        script = (f"read_verilog {os.path.join(HERE, src)}; chparam {ch} top; "
                  f"synth_ice40 {flags} -top top -json {js}")
        subprocess.run(["yowasp-yosys", "-q", "-p", script], check=True)
    return tag, js

def pnr(tag, js, seed):
    rep = os.path.join(OUT, "work", f"{tag}_s{seed}.rep.json")
    p = subprocess.run(["yowasp-nextpnr-ice40", "--hx8k", "--package", "ct256",
                        "--json", js, "--seed", str(seed), "--freq", str(FREQ),
                        "--timing-allow-fail", "--report", rep],
                       capture_output=True, text=True)
    log = p.stdout + p.stderr
    fm = [float(x) for x in re.findall(r"Max frequency for clock '[^']*': ([0-9.]+) MHz", log)]
    r = json.load(open(rep))
    cp = next(c for c in r["critical_paths"]
              if c["from"].startswith("posedge") and c["to"].startswith("posedge"))
    kinds = {}
    for e in cp["path"]:
        kinds[e["type"]] = kinds.get(e["type"], 0.0) + e["delay"]
    lut_levels = sum(1 for e in cp["path"] if e["type"] == "logic" and e["to"]["port"] == "O")
    carry_hops = sum(1 for e in cp["path"] if e["type"] == "logic" and e["to"]["port"] == "COUT")
    os.remove(rep)
    return {"fmax_place": fm[0], "fmax_route": fm[-1],
            "fmax_report": list(r["fmax"].values())[0]["achieved"],
            "path_ns": sum(e["delay"] for e in cp["path"]),
            "by_type": {k: round(v, 4) for k, v in kinds.items()},
            "lut_levels": lut_levels, "carry_hops": carry_hops,
            "lcs": r["utilization"]["ICESTORM_LC"]["used"]}

def main():
    os.makedirs(os.path.join(OUT, "work"), exist_ok=True)
    synthd = [synth(*c) + (c[0], c[1]) for c in CONFIGS]
    jobs = [(tag, js, name, W, s) for tag, js, name, W in synthd for s in SEEDS]
    def go(j):
        tag, js, name, W, s = j
        return {"design": name, "W": W, "seed": s, **pnr(tag, js, s)}
    with ThreadPoolExecutor(2) as ex, open(os.path.join(OUT, "results.jsonl"), "w") as f:
        for row in ex.map(go, jobs):
            f.write(json.dumps(row) + "\n"); f.flush()
            print(row["design"], row["W"], row["seed"], row["fmax_route"], flush=True)

if __name__ == "__main__":
    main()
