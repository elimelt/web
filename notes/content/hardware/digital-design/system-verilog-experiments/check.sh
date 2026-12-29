#!/bin/bash
# Every claim on the page that a tool can check. Needs iverilog, verilator and yosys.
# ./check.sh | sed "s:/tmp/tmp[^/]*/::" > results.txt
cd "$(dirname "$0")"; T=$(mktemp -d)
sim() { iverilog -g2012 -o $T/a "$@" 2>&1 && vvp $T/a; }
cells() { yosys -p "read_verilog -sv $1; ${2:-synth -flatten}; opt_clean; tee -q -o $T/s stat" >$T/log 2>&1 || { grep -m1 ERROR $T/log; return; }; grep -E '^ +\$' $T/s | awk '{printf "%s x%s  ",$1,$2} END{print ""}'; rm -f $T/s; }
say() { echo; echo "== $*"; }

say "AOI: the cells each description becomes"
sed 's/  F = 1;//; s/^end$/  F = 1;\nend/' aoi_block.sv > $T/default_last.sv
for f in aoi_line aoi_backwards aoi_gates aoi_block; do echo "$f: $(cells $f.sv)"; done
echo "aoi_block with F = 1 as its last line: $(cells $T/default_last.sv) (no cells)"
say "AOI: each description against F = ~(AB + CD), 16 inputs, and all 24 orders of the assigns"
cat > $T/tb.sv <<'V'
module tb; logic A,B,C,D,F; int bad=0; AOI d(.*);
initial begin for (int i=0;i<16;i++) begin {A,B,C,D}=i; #1 if (F !== ~((A&B)|(C&D))) bad++; end $display("%0d of 16 wrong", bad); end endmodule
V
for f in aoi_line aoi_backwards aoi_gates aoi_block; do echo "$f: $(sim $T/tb.sv $f.sv)"; done
python3 - $T <<'P'
import itertools, sys
L = ["assign F=~O;", "assign O=AB|CD;", "assign CD=C&D;", "assign AB=A&B;"]
for i, p in enumerate(itertools.permutations(L)):
    open(f"{sys.argv[1]}/p{i}.sv", "w").write("module AOI(output logic F, input logic A,B,C,D); logic AB,CD,O;" + "".join(p) + "endmodule\n")
P
for i in $(seq 0 23); do sim $T/tb.sv $T/p$i.sv; done | sort | uniq -c

say "MUX2 test bench"
sim mux2_tb.sv mux2.sv aoi_line.sv
echo "- I and J swapped:"; sed 's/\.A(I)/.A(J)/; s/\.D(J)/.D(I)/' mux2.sv > $T/sw.sv; sim mux2_tb.sv $T/sw.sv aoi_line.sv
echo "- V not connected inside, compared with !=="; sed '/G3/d' mux2.sv > $T/nc.sv; sim mux2_tb.sv $T/nc.sv aoi_line.sv | sort | uniq -c | sort -rn | head -3
echo "- the same, compared with !="; sed 's/!==/!=/' mux2_tb.sv > $T/ne.sv; sim $T/ne.sv $T/nc.sv aoi_line.sv

say "Two sources"
cat > $T/two.sv <<'V'
module t(input logic a,b, output logic y); assign y = a; assign y = b; endmodule
V
sim $T/two.sv
cat > $T/net.sv <<'V'
module t; wire y; logic a,b, never; assign y = a; assign y = b; wire none; logic g;
initial begin a=1;b=1; #1 $display("1 1 -> %b",y); a=0; #1 $display("0 1 -> %b",y); a='z; #1 $display("z 1 -> %b",y); b='z; #1 $display("z z -> %b",y);
$display("wire with no driver %b, variable never assigned %b", none, never); $display("0&x %b, 1&x %b, 1|x %b, 1&z %b", 1'b0&never, 1'b1&never, 1'b1|never, 1'b1&none); end endmodule
V
sim $T/net.sv
cat > $T/pairs.sv <<'V'
module t; logic a, b; wire y; assign y = a; assign y = b; logic [0:3] v = 4'b01xz;
initial for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) begin a = v[i]; b = v[j]; #1 $display("wire driven by %b and %b reads %b", a, b, y); end endmodule
V
sim $T/pairs.sv
echo 'module p(input logic a, output logic y); always_comb begin a = 1; y = a; end endmodule' > $T/in.sv; echo "- writing to an input:"; sim $T/in.sv
cat > $T/in2.sv <<'V'
module p(input logic a, output logic y); assign a = 1; assign y = a; endmodule
module tb; logic a=0, y; p u(.*); initial #1 $display("a is 0 outside, assigned 1 inside: y is %b", y); endmodule
V
echo "- assign to an input:"; sim $T/in2.sv; verilator --lint-only --timing --top-module tb $T/in2.sv 2>&1 | grep ^%Error-A | sed "s#$T/##"
echo 'module t(input logic a,b,c, output logic y); logic carry; assign cary = a & b; assign y = carry | c; endmodule' > $T/typo.sv
echo "- misspelled name, no flags:"; iverilog -g2012 -o $T/a $T/typo.sv; echo "- with -Wall:"; iverilog -g2012 -Wall -o $T/a $T/typo.sv 2>&1 | sed "s#$T/##"
echo "- with default_nettype none:"; (echo '`default_nettype none'; cat $T/typo.sv) > $T/typo2.sv; iverilog -g2012 -o $T/a $T/typo2.sv 2>&1 | sed "s#$T/##"
echo 'module t(input logic clk,a,b, output logic y); always_ff @(posedge clk) y <= a; always_ff @(posedge clk) y <= b; endmodule' > $T/ff2.sv
echo "- two always_ff blocks write y: icarus -Wall:"; iverilog -g2012 -Wall -o $T/a $T/ff2.sv; echo "- yosys:"; yosys -q -p "read_verilog -sv $T/ff2.sv; proc; check" 2>&1 | sed "s#$T/##" | head -1
echo "module t(input logic a,b, output logic y); always_comb y = a; always_comb y = b; endmodule" > $T/comb2.sv
echo "- two always_comb blocks write y: icarus -Wall:"; iverilog -g2012 -Wall -o $T/a $T/comb2.sv; echo "- yosys:"; yosys -q -p "read_verilog -sv $T/comb2.sv; proc; check" 2>&1 | sed "s#$T/##" | head -1

say "The loop: adders for N bits"
for n in 4 8 16; do echo "N=$n: $(cells ones.sv "chparam -set N $n ones; proc")  after opt: $(cells ones.sv "chparam -set N $n ones; proc; opt")"; done

say "The case left out"
M='module m(input logic SEL,I,J, output logic V);'
echo "$M always_comb begin if (SEL) V = I; else V = J; end endmodule" > $T/else.sv
echo "$M always_comb begin if (SEL) V = I; end endmodule" > $T/noelse.sv
echo "$M always @(*) begin if (SEL) V = I; end endmodule" > $T/star.sv
sed 's/always_comb/always @(*)/; /F = 1/d' aoi_block.sv > $T/nodef.sv
for f in else noelse star nodef; do echo "$f: $(cells $T/$f.sv proc | sed "s#$T/##")"; done
for f in noelse star; do echo "- $f, icarus -Wall:"; iverilog -g2012 -Wall -o $T/a $T/$f.sv; echo "- $f, verilator:"; verilator --lint-only $T/$f.sv 2>&1 | grep ^% | sed "s#$T/##"; done
cat > $T/ntb.sv <<'V'
module tb; logic A,B,C,D,F; AOI d(.*); initial begin {A,B,C,D}=0; #1 $write("F: %b ",F); {A,B}=3; #1 $write("%b ",F); for (int i=0;i<16;i++) begin {A,B,C,D}=i; #1 $write("%b",F); end $display(""); end endmodule
V
echo "- an else that assigns something else: $(echo 'module m(input logic a, output logic x,y); always_comb begin if (a) x = 1; else y = 1; end endmodule' > $T/oe.sv; cells $T/oe.sv proc | sed "s#$T/##")"
echo "- AOI block without F = 1; start, after A=B=1, then all 16 inputs:"; sim $T/ntb.sv $T/nodef.sv

say "Two clocked blocks with =, in either order in the file, and with <="
for op in "=" "<="; do for o in "q1 $op d;|q2 $op q1;" "q2 $op q1;|q1 $op d;"; do
echo "module s(input logic clk,d, output logic q1,q2); always_ff @(posedge clk) ${o%|*} always_ff @(posedge clk) ${o#*|} endmodule" > $T/r.sv
echo 'module tb; logic clk=0,d=1,q1,q2; s u(.*); initial begin #1 clk=1; #1 $display("after one edge with d=1: q1 %b q2 %b",q1,q2); end endmodule' > $T/rt.sv
echo "${o/|/ | }  $(sim $T/rt.sv $T/r.sv)"; done; done
say "A counter without a reset"
echo 'module tb; logic clk=0; logic [3:0] n; always_ff @(posedge clk) n <= n + 1; initial begin repeat (10) begin #1 clk=1; #1 clk=0; end $display("after 5+ edges n=%b",n); end endmodule' > $T/c.sv; sim $T/c.sv
rm -rf $T
