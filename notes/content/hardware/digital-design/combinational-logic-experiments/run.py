"""Synthesize W-bit adders with five carry networks through three Yosys/ABC
flows, and record gate counts by type, Yosys's CMOS transistor estimate
(stat -tech cmos) and logic depth in gates (ltp -noff). Each netlist is then
proved equivalent to Yosys's own `a + b` with equiv_* passes.

Also maps the 3-input majority function, written as its canonical sum of
products, to four gate sets.

Usage: python run.py OUTDIR   (yowasp-yosys on PATH, or YOSYS=/path/to/yosys)
Writes OUTDIR/adders.jsonl and OUTDIR/majority.jsonl.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
YOSYS = os.environ.get("YOSYS", "yowasp-yosys")
OUT = sys.argv[1]
WIDTHS = [4, 8, 16, 32, 64]
REPS = 3  # synthesis is deterministic; repeats check that
# How each $lcu (carry network) is mapped. Brent-Kung is Yosys's default.
ARCHS = {
    "ripple": f"-map +/techmap.v -map {HERE}/ripple-lcu.v",
    "brent-kung": "",
    "sklansky": "-map +/techmap.v -map +/choices/sklansky.v",
    "kogge-stone": "-map +/techmap.v -map +/choices/kogge-stone.v",
    "han-carlson": "-map +/techmap.v -map +/choices/han-carlson.v",
}
# struct: the network as written, in 2-input AND/OR/XOR gates (no optimization
#   beyond constant folding and removing unused gates).
# map: ABC maps the same structure to NAND/NOR/NOT without restructuring.
# abc: ABC's default script, whose dc2 and &dch passes rewrite the logic for area.
FLOWS = {
    "struct": "",
    "map": "abc -g cmos2 -script +strash;map;",
    "abc": "abc -g cmos2;",
}

def stats(text):
    cells = {m.group(2): int(m.group(1)) for m in re.finditer(r"^\s+(\d+)\s+\$_(\w+)_\s*$", text, re.M)}
    return {"cells": cells, "gates": sum(cells.values()),
            "transistors": int(re.search(r"transistors:\s+(\d+)", text).group(1)),
            "depth": int(re.search(r"length=(\d+)", text).group(1))}

def synth(arch, W, flow, rep):
    tag = f"{arch}_{W}_{flow}_{rep}"
    st, net = (os.path.join(OUT, "work", f"{tag}.{x}") for x in ("txt", "v"))
    script = (f"read_verilog {HERE}/add.v; chparam -set W {W} top; hierarchy -top top; proc; alumacc; "
              f"techmap {ARCHS[arch]}; opt -fast; {FLOWS[flow]} opt_clean -purge; "
              f"tee -q -o {st} stat -tech cmos; tee -q -a {st} ltp -noff; write_verilog -noattr {net}")
    subprocess.run([YOSYS, "-q", "-p", script], check=True, capture_output=True)
    row = {"arch": arch, "W": W, "flow": flow, "rep": rep, **stats(open(st).read())}
    os.remove(st)
    if rep == 0:
        row["equiv_to_plus"] = equiv(W, net)
    os.remove(net)
    return row

def equiv(W, net):
    script = (f"read_verilog {HERE}/add.v; chparam -set W {W} top; hierarchy -top top; proc; rename top gold; "
              f"design -stash gold; read_verilog -icells {net}; rename top gate; design -stash gate; "
              f"design -copy-from gold -as gold gold; design -copy-from gate -as gate gate; "
              f"equiv_make gold gate eq; hierarchy -top eq; equiv_simple; equiv_induct; equiv_status -assert")
    return subprocess.run([YOSYS, "-q", "-p", script], capture_output=True).returncode == 0

MAJ_SETS = {"as written": "", "AND,OR": "abc -g AND,OR;", "cmos2": "abc -g cmos2;", "cmos3": "abc -g cmos3;"}

def majority():
    rows = []
    for name, cmd in MAJ_SETS.items():
        st = os.path.join(OUT, "work", "maj.txt")
        subprocess.run([YOSYS, "-q", "-p", f"read_verilog {HERE}/maj.v; proc; techmap; opt -fast; {cmd} "
                        f"opt_clean -purge; tee -q -o {st} stat -tech cmos; tee -q -a {st} ltp -noff"],
                       check=True, capture_output=True)
        rows.append({"gate_set": name, **stats(open(st).read())})
    return rows

def main():
    os.makedirs(os.path.join(OUT, "work"), exist_ok=True)
    jobs = [(a, W, f, r) for r in range(REPS) for a in ARCHS for W in WIDTHS for f in FLOWS]
    with ThreadPoolExecutor(2) as ex, open(os.path.join(OUT, "adders.jsonl"), "w") as f:
        for row in ex.map(lambda j: synth(*j), jobs):
            f.write(json.dumps(row) + "\n"); f.flush()
            print(row["arch"], row["W"], row["flow"], row["rep"], row["gates"], row["depth"],
                  row.get("equiv_to_plus", ""), flush=True)
    with open(os.path.join(OUT, "majority.jsonl"), "w") as f:
        for row in majority():
            f.write(json.dumps(row) + "\n")

if __name__ == "__main__":
    main()
