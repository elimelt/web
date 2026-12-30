module m (input logic a, output logic [9:0] LEDR);
  // show
  // output logic [9:0] LEDR
  assign LEDR[0] = a;
  // end
endmodule

`ifndef SYNTHESIS
module tb;
  logic a;
  logic [9:0] LEDR;
  m dut (.*);
  initial begin
    a = 1; #10 $display("a=1 LEDR=%b", LEDR);
  end
endmodule
`endif
