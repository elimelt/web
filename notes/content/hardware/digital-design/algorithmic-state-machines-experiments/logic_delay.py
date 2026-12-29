"""Longest path of the four GCD circuits through iCE40 HX cells, as Yosys
adds it up from its cell library. No wires, no placement: an estimate for
comparing the circuits, not a clock. Writes logic-delay.txt.
Run in this folder: python3 logic_delay.py"""
import re, subprocess

files = "gcd.sv gcd_bin.sv gcd_split.sv gcd_pair.sv"
lines = [subprocess.run(["yosys", "-V"], capture_output=True, text=True).stdout.split(" (")[0],
         "mapper width circuit    ps  against gcd"]
for mapper in ("abc", "abc9"):
    for width in (8, 16):
        ps = {}
        for top in ("gcd", "gcd_split", "gcd_pair", "gcdb"):
            out = subprocess.run(["yosys", "-p", f"read_verilog -sv {files}; chparam -set W {width} {top}; "
                f"synth_ice40 -device hx {'-abc9' if mapper == 'abc9' else ''} -flatten -top {top}; "
                "read_verilog -lib -specify -D ICE40_HX +/ice40/cells_sim.v; sta"],
                check=True, capture_output=True, text=True).stdout
            ps[top] = int(re.search(r"Latest arrival time in '\w+' is (\d+)", out)[1])
            lines.append(f"{mapper:6} {width:5} {top:9} {ps[top]:5}  {ps[top] / ps['gcd']:.2f}")
text = "\n".join(lines) + "\n"
open("logic-delay.txt", "w").write(text)
print(text, end="")
