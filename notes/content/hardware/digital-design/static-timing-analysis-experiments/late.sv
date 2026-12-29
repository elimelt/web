// Two multiplexers share one select. The longest route, a to y
// through both 3 ns blocks, adds up to 8 ns. Every one of the 56
// input changes is applied to the settled circuit, once with all
// inputs changing together and once with s 3.5 ns after a and b.
// Prints one line per change: before, after, delay of s, then
// name@time=value for every edge of every wire.
//   iverilog -g2012 -o late late.sv && ./late > late-edges.txt
`timescale 1ns/100ps
module late(input logic a, b, s, output logic slow1, m1, slow2, y);
  always @* slow1 <= #3 a;
  always @* m1    <= #1 s ? slow1 : b;
  always @* slow2 <= #3 m1;
  always @* y     <= #1 s ? m1 : slow2;
endmodule

module late_tb;
  logic a, b, s, slow1, m1, slow2, y, on = 0;
  realtime t0;
  late dut(.*);
  always @(slow1) if (on) $write(" slow1@%0.1f=%b", $realtime - t0, slow1);
  always @(m1)    if (on) $write(" m1@%0.1f=%b", $realtime - t0, m1);
  always @(slow2) if (on) $write(" slow2@%0.1f=%b", $realtime - t0, slow2);
  always @(y)     if (on) $write(" y@%0.1f=%b", $realtime - t0, y);
  initial
    for (int d = 0; d < 2; d++)
      for (int p = 0; p < 8; p++)
        for (int q = 0; q < 8; q++) if (p != q) begin
          on = 0; {a, b, s} = p[2:0]; #20;
          t0 = $realtime; on = 1;
          $write("%b %b %0.1f", p[2:0], q[2:0], d * 3.5);
          if (d == 0) {a, b, s} = q[2:0];
          else begin {a, b} = q[2:1]; #3.5 s = q[0]; end
          #20 $write("\n");
        end
endmodule
