// W-bit unsigned adder with carry-out; Yosys turns `+` into $alu -> $lcu.
module top #(parameter W = 16) (input [W-1:0] a, b, output [W:0] s);
  assign s = a + b;
endmodule
