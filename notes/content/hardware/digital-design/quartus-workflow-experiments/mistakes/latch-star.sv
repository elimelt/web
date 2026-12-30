module m (input logic en, d, output logic q);
  // show
  always @(*)
    if (en) q = d;
  // end
endmodule

`ifndef SYNTHESIS
module tb;
  logic en, d, q;
  m dut (.*);
  initial begin
    en = 1; d = 1; #10 $display("en=1 d=1 q=%b", q);
    en = 0; d = 0; #10 $display("en=0 d=0 q=%b", q);
  end
endmodule
`endif
