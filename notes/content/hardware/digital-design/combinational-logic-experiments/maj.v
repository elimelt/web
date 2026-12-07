// 3-input majority written as its canonical sum of products (four minterms).
module top (input a, b, c, output m);
  assign m = (~a & b & c) | (a & ~b & c) | (a & b & ~c) | (a & b & c);
endmodule
