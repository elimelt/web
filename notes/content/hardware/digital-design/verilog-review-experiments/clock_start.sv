// Two benches for detect11 that differ in how the clock starts. `initial`
// blocks may run in any order, and here the stimulus comes first.
module late_start;
  logic clk, reset, w, z;
  detect11 dut (.*);
  initial begin
    reset = 1; w = 0; @(negedge clk);
    $display("initial clk = 0;  first falling edge at t=%0t", $time);
    reset = 0; w = 1; repeat (2) @(negedge clk);
    $display("initial clk = 0;  z=%b", z);
  end
  initial clk = 0;
  always #5 clk = ~clk;
endmodule

module declared;
  logic clk = 0;
  logic reset, w, z;
  detect11 dut (.*);
  initial begin
    reset = 1; w = 0; @(negedge clk);
    $display("logic clk = 0;    first falling edge at t=%0t", $time);
    reset = 0; w = 1; repeat (2) @(negedge clk);
    $display("logic clk = 0;    z=%b", z);
  end
  always #5 clk = ~clk;
endmodule

module clock_start;
  late_start a ();
  declared   b ();
  initial #40 $finish(0);
endmodule
