module m (input logic a, b, c, output logic y);
  // show
  logic carry;
  assign cary = a & b;
  assign y = carry | c;
  // end
endmodule

`ifndef SYNTHESIS
module tb;
  logic a, b, c, y;
  m dut (.*);
  initial begin
    a = 1; b = 1; c = 0; #10 $display("a=1 b=1 c=0 carry=%b y=%b", dut.carry, y);
  end
endmodule
`endif
