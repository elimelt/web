"""The multiplexer with its else and without it, given the same inputs.
2,000 random steps in Icarus, one input changed at a time, written to
lost_else.txt as SEL I J, V with else, V without. Usage: python3 lost_else.py"""
import os
import random
import subprocess
import tempfile

here = os.path.dirname(os.path.abspath(__file__))
T = tempfile.mkdtemp()
random.seed(369)
v, steps = [1, 1, 0], []
for _ in range(2000):
    steps.append("".join(map(str, v)))
    v[random.randrange(3)] ^= 1
with open(f"{T}/t.sv", "w") as f:
    f.write("""module whole(input logic SEL, I, J, output logic V);
always_comb begin if (SEL) V = I; else V = J; end endmodule
module lost(input logic SEL, I, J, output logic V);
always_comb begin if (SEL) V = I; end endmodule
module tb; logic SEL, I, J, a, b; logic [2:0] in[0:1999];
whole w(SEL, I, J, a); lost l(SEL, I, J, b);
initial begin $readmemb("%s/in", in); for (int k = 0; k < 2000; k++) begin
{SEL, I, J} = in[k]; #1 $display("%%b%%b%%b %%b %%b", SEL, I, J, a, b); end end
endmodule
""" % T)
with open(f"{T}/in", "w") as f:
    f.write("\n".join(steps) + "\n")
subprocess.run(["iverilog", "-g2012", "-o", f"{T}/a", f"{T}/t.sv"], check=True)
out = subprocess.run(["vvp", f"{T}/a"], check=True, capture_output=True, text=True).stdout
with open(os.path.join(here, "lost_else.txt"), "w") as f:
    f.write(out)
