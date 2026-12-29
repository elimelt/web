"""Simulates the four counters and the four GCD circuits with Icarus Verilog
and counts cells with Yosys. Writes schedules.json, count.txt and trace.txt.
Run in this folder: python3 schedules.py"""
import hashlib, json, re, statistics, subprocess, tempfile, os

tmp = tempfile.mkdtemp()

def sim(*files):
    out = os.path.join(tmp, "sim")
    subprocess.run(["iverilog", "-g2012", "-o", out, *files], check=True)
    r = subprocess.run(["vvp", "-n", out], check=True, capture_output=True, text=True)
    return [l for l in r.stdout.splitlines() if "$finish" not in l]

def save(name, lines):
    open(name, "w").write("\n".join(lines) + "\n")

save("count.txt", sim("count.sv", "count_tb.sv"))
save("trace.txt", sim("gcd.sv", "trace_tb.sv"))
print(sim("gcd.sv", "zero_tb.sv")[0])

sv = ["gcd.sv", "gcd_bin.sv", "gcd_split.sv", "gcd_pair.sv"]
lines = sim(*sv, "schedules_tb.sv")
assert lines.pop() == "wrong results 0"
rows = [list(map(int, l.split())) for l in lines]
tops = ["gcd_split", "gcd", "gcd_pair", "gcdb"]
result = {"pairs": len(rows), "columns": "x y " + " ".join(tops),
          "sha256": hashlib.sha256("\n".join(lines).encode()).hexdigest()}
for i, top in enumerate(tops):
    c = [r[2 + i] for r in rows]
    yosys = subprocess.run(["yosys", "-p", f"read_verilog -sv {' '.join(sv)}; "
        f"synth_ice40 -flatten -top {top}; stat"], check=True, capture_output=True, text=True).stdout
    cells = {k: int(n) for k, n in re.findall(r"(SB_\w+)\s+(\d+)", yosys.split("Printing statistics.")[-1])}
    result[top] = {"mean": round(statistics.mean(c), 2), "median": statistics.median(c), "max": max(c),
                   "luts": cells["SB_LUT4"], "flip_flops": sum(n for k, n in cells.items() if k.startswith("SB_DFF"))}
result["binary slower than gcd"] = sum(r[5] > r[3] for r in rows)
result["same"] = sum(r[5] == r[3] for r in rows)

# The two worst cases, by the cycle-level models in ref.py, all pairs of W bits.
from ref import binary, latency, subtractive
for w in range(2, 8):
    n = range(1, 1 << w)
    assert max(latency(subtractive(x, y, w)) for x in n for y in n) == 2 ** w
    assert max(latency(binary(x, y, w)) for x in n for y in n) == 2 * w + 1
result["tools"] = [subprocess.run(["yosys", "-V"], capture_output=True, text=True).stdout.split(" (")[0],
                   subprocess.run(["iverilog", "-V"], capture_output=True, text=True).stdout.split(" (")[0]]
json.dump(result, open("schedules.json", "w"), indent=1)
print(json.dumps(result, indent=1))
