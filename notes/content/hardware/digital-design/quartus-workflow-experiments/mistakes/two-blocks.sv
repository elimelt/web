module m (input logic clk, a, b, output logic y);
  // show
  always @(posedge clk) y <= a;
  always @(posedge clk) y <= b;
  // end
endmodule

`ifndef SYNTHESIS
module tb;
  logic clk, a, b, y;
  m dut (.*);
  initial begin
    clk = 0; a = 1; b = 0; #10 clk = 1; #10 $display("a=1 b=0 y=%b", y);
    clk = 0; a = 0; b = 1; #10 clk = 1; #10 $display("a=0 b=1 y=%b", y);
  end
endmodule
`endif
