`timescale 1ns/1ns
// The flip-flop of the ClosingRing figure: two rings, two doors.
// One gate delay is 20 ns, so a step of 5 is a quarter of a gate.
module flop #(parameter T = 20, SHUT = T) (input clk, d, output q);
  wire shut, m, mi, mf, s, si, sf;
  assign #SHUT shut = clk;         // clock, late by an inverter
  assign #T m  = shut ? mf : d;    // first door
  assign #T mi = ~m;
  assign #T mf = ~mi;
  assign #T s  = clk ? mf : sf;    // second door
  assign #T si = ~s;
  assign #T sf = ~si;
  assign q = sf;
endmodule

// D changes at x, from 4 gates before the edge to 1.5 after it.
// -Psweep.SHUT=1 or 40 gives a nearly instant or a slow clock inverter.
// Prints every change of the first ring's output and of Q, in ticks after the edge.
module sweep;
  parameter SHUT = 20;
  reg clk, d; wire q; integer x, v; time edge_at;
  flop #(.SHUT(SHUT)) f(clk, d, q);
  always @(f.mf) if (edge_at && $time > edge_at - 100) $write(" r%0d", $signed($time - edge_at));
  always @(q)    if (edge_at && $time > edge_at - 100) $write(" q%0d", $signed($time - edge_at));
  initial for (v = 0; v < 2; v = v + 1) for (x = -80; x <= 30; x = x + 5) begin
    edge_at = 0; clk = 0; d = v; #800 clk = 1; #800 clk = 0; #800;
    $write("%0d %0d", v, x);
    edge_at = $time + 200;
    fork #200 clk = 1; #(200 + x) d = ~d; #(200 + 260); join
    $display(" = %0d", q);
  end
endmodule
