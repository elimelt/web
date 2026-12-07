"""Summarizes mix.py output: per-benchmark class fractions, their median and
range across benchmarks, and the multicycle CPI each mix implies.

usage: python summarize.py results/*.jsonl > results/summary.json
"""
import json
import statistics
import sys

# Cycles per class in the textbook multicycle design: loads take 5 cycles
# (IF ID EX MEM WB), stores and register-writing instructions 4, branches 3.
CYCLES = {"load": 5, "store": 4, "branch": 3, "jal": 4, "jalr": 4, "alu_reg": 4, "alu_imm": 4, "upper": 4, "muldiv": 4, "system": 4}
GROUPS = {
    "load": ["load"],
    "store": ["store"],
    "branch": ["branch"],
    "jump": ["jal", "jalr"],
    "alu": ["alu_reg", "alu_imm", "upper"],
    "muldiv": ["muldiv"],
}


def load(path):
    return [json.loads(line) for line in open(path)]


def summary(rows):
    out = {"benchmarks": {}, "groups": {}}
    for r in rows:
        assert r["verified"] and not r["capstone_mismatches"], r["elf"]
        n = r["instructions"]
        frac = {g: sum(r["mix"].get(c, 0) for c in cs) / n for g, cs in GROUPS.items()}
        cpi = sum(CYCLES[c] * k for c, k in r["mix"].items()) / n
        out["benchmarks"][r["elf"]] = {
            "instructions": n,
            "fractions": {g: round(v, 4) for g, v in frac.items()},
            "branch_taken": round(r["branches_taken"] / r["branches"], 4) if r["branches"] else None,
            "multicycle_cpi": round(cpi, 3),
        }
    b = out["benchmarks"].values()
    for key in list(GROUPS) + ["branch_taken", "multicycle_cpi"]:
        vals = [x["fractions"][key] if key in GROUPS else x[key] for x in b]
        out["groups"][key] = {"median": round(statistics.median(vals), 4), "min": round(min(vals), 4), "max": round(max(vals), 4)}
    return out


if __name__ == "__main__":
    res = {}
    for p in sys.argv[1:]:
        name = p.split("/")[-1].removesuffix(".jsonl")
        res[name] = summary(load(p))
    base = res.get("rv32im-O2")
    if base and "rv32i-O2" in res:
        ratios = {k: res["rv32i-O2"]["benchmarks"][k]["instructions"] / v["instructions"] for k, v in base["benchmarks"].items()}
        res["rv32i_over_rv32im_instructions"] = {k: round(v, 3) for k, v in sorted(ratios.items())}
    json.dump(res, sys.stdout, indent=1)
    print()
    for name, s in res.items():
        if "groups" not in s:
            continue
        print(f"\n{name}", file=sys.stderr)
        for k, g in s["groups"].items():
            print(f"  {k:15s} median {g['median']:.4f}  range {g['min']:.4f} .. {g['max']:.4f}", file=sys.stderr)
