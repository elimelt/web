"""Which step of ABC's default script undoes a fast adder? Maps the same 64-bit
adders to NAND, NOR and NOT with that script, whole and with `dc2` left out, and
prints transistors and levels. Every netlist is proved equal to a + b.

Usage: python dc2.py > dc2.jsonl   (yosys on PATH, or YOSYS=/path/to/yosys)
"""
import json, os, re, subprocess, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
YOSYS = os.environ.get("YOSYS", "yosys")
W = 64
ADDERS = {
    "ripple": f"-map +/techmap.v -map {HERE}/ripple-lcu.v",
    "brent-kung": "",
    "kogge-stone": f"-map +/techmap.v -map {HERE}/kogge-stone-lcu.v",
}
# From `yosys -p "help abc"`: what -g runs when it is given no script.
DEFAULT = "strash;&get,-n;&fraig,-x;&put;scorr;dc2;dretime;strash;&get,-n;&dch,-f;&nf;&put"
SCRIPTS = {
    "none": None,
    "default": "",
    "default, spelled out": f"-script +{DEFAULT}",
    "default without dc2": f"-script +{DEFAULT.replace('dc2;', '')}",
    "-fast": "-fast",
}
TOP = f"read_verilog {HERE}/add.v; chparam -set W {W} top; hierarchy -top top; proc;"

def yosys(script):
    return subprocess.run([YOSYS, "-q", "-p", script], capture_output=True, text=True)

def equal(net):
    return yosys(f"{TOP} rename top gold; design -stash gold; read_verilog -icells {net}; rename top gate; "
                 "design -stash gate; design -copy-from gold -as gold gold; design -copy-from gate -as gate gate; "
                 "equiv_make gold gate eq; hierarchy -top eq; equiv_simple; equiv_induct; equiv_status -assert").returncode == 0

with tempfile.TemporaryDirectory() as tmp:
    version = subprocess.run([YOSYS, "-V"], capture_output=True, text=True).stdout.split(" (")[0].strip()
    for adder, maps in ADDERS.items():
        for name, how in SCRIPTS.items():
            st, net = f"{tmp}/st", f"{tmp}/net.v"
            abc = "" if how is None else f"abc -g cmos2 {how};"
            r = yosys(f"{TOP} alumacc; techmap {maps}; opt -fast; {abc} opt_clean -purge; "
                      f"tee -q -o {st} stat -tech cmos; tee -q -a {st} ltp -noff; write_verilog -noattr {net}")
            assert r.returncode == 0, r.stderr
            text = open(st).read()
            print(json.dumps({"version": version, "adder": adder, "W": W, "abc": name,
                              "transistors": int(re.search(r"transistors:\s+(\d+)", text)[1]),
                              "levels": int(re.search(r"length=(\d+)", text)[1]), "equals_plus": equal(net)}), flush=True)
