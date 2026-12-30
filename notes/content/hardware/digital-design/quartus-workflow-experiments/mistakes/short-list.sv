module m (input logic a, b, output logic y);
  // show
  always @(a)
    y = a & b;
  // end
endmodule

`ifndef SYNTHESIS
module tb;
  logic a, b, y;
  m dut (.*);
  initial begin
    a = 0; b = 0; #10 $display("a=0 b=0 y=%b", y);
    a = 1; b = 0; #10 $display("a=1 b=0 y=%b", y);
    a = 1; b = 1; #10 $display("a=1 b=1 y=%b", y);
  end
endmodule
`endif
