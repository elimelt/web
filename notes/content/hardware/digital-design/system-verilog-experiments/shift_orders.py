"""Three clocked assignments in every order and with every mix of = and <=:
what each flip-flop's D input is wired to (Yosys), and what the registers hold
after each of four edges (Icarus). 48 blocks, written to shift_orders.json.
Usage: python3 shift_orders.py"""
import itertools
import json
import os
import subprocess
import tempfile

LINES = ["q1 {} d;", "q2 {} q1;", "q3 {} q2;"]
D = "1011"
T = tempfile.mkdtemp()
TB = """module tb; logic clk = 0, d, q1, q2, q3; s u(.*); logic [0:3] ds = 4'b%s;
initial begin for (int i = 0; i < 4; i++) begin d = ds[i]; #1 clk = 1; #1 clk = 0;
$write("%%b%%b%%b ", q1, q2, q3); end end endmodule
""" % D


def run(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout


def wires(src):
    run("yosys", "-q", "-p", f"read_verilog -sv {src}; proc; opt_clean; write_json {T}/s.json")
    m = json.load(open(f"{T}/s.json"))["modules"]["s"]
    name = {v["bits"][0]: n for n, v in m["netnames"].items() if n[0] != "$"}
    flops = [c["connections"] for c in m["cells"].values()]
    return {name[f["Q"][0]]: name[f["D"][0]] for f in flops}


out = []
for ops in itertools.product(("=", "<="), repeat=3):
    for order in itertools.permutations(range(3)):
        body = " ".join(LINES[i].format(ops[i]) for i in order)
        src = f"{T}/s.sv"
        with open(src, "w") as f:
            f.write("module s(input logic clk, d, output logic q1, q2, q3);\n"
                    f"always_ff @(posedge clk) begin {body} end\nendmodule\n")
        with open(f"{T}/tb.sv", "w") as f:
            f.write(TB)
        run("iverilog", "-g2012", "-o", f"{T}/a", src, f"{T}/tb.sv")
        d = wires(src)
        out.append({"order": order, "ops": ops, "d": [d["q1"], d["q2"], d["q3"]],
                    "trace": run("vvp", f"{T}/a").split()})

here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here, "shift_orders.json"), "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(o) for o in out) + "\n]\n")
for ops in ("===", "<=<=<="):
    good = [o for o in out if "".join(o["ops"]) == ops and o["d"] == ["d", "q1", "q2"]]
    print(ops[:len(ops) // 3], "everywhere:", len(good), "of 6 orders make a chain")
