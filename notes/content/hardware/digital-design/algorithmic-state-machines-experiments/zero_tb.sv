// With y = 0 the circuit subtracts nothing from a for ever.
module zero_tb;
  logic clk = 0, reset = 1, start = 0, ready;
  logic [7:0] x = 5, y = 0, result;
  gcd #(8) u(.*);
  always #5 clk = ~clk;
  initial begin
    @(negedge clk); reset = 0; start = 1;
    @(negedge clk); start = 0;
    repeat (100000) @(negedge clk);
    $display("after 100000 cycles: ready = %b, a = %0d", ready, u.d_unit.a);
    $finish;
  end
endmodule
