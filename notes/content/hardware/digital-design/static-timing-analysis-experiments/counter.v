// W-bit synchronous counter: the timed path is the increment through the carry chain.
module top #(parameter W = 8) (input clk, input rst, output dout);
  reg [W-1:0] c;
  always @(posedge clk) if (rst) c <= 0; else c <= c + 1'b1;
  assign dout = c[W-1];
endmodule
