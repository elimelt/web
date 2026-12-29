module m (input logic d1, d2, output logic y);
  // show
  // meant: d1 & d2
  assign y = d1 | d2;
  // end
endmodule

`ifndef SYNTHESIS
module tb;
  logic d1, d2, y;
  m dut (.*);
  initial begin
    d1 = 1; d2 = 1; #10 $display("d1=1 d2=1 y=%b", y);
    d1 = 1; d2 = 0; #10 $display("d1=1 d2=0 y=%b", y);
  end
endmodule
`endif
