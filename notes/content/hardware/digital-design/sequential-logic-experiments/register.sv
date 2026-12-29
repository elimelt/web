module register #(parameter N = 8)
  (input  logic clk, reset, input  logic [N-1:0] d,
   output logic [N-1:0] q);

  always_ff @(posedge clk)
    if (reset) q <= '0;
    else       q <= d;

endmodule

module register_test;
  logic clk = 0, reset = 0; logic [7:0] d = 8'h5a, q;
  register dut (.*);
  always #5 clk = ~clk;            // edges at 5, 15, 25, 35
  initial begin
    #7  assert (q == 8'h5a) else $fatal(1, "load");
    d = 8'h33; #2 assert (q == 8'h5a) else $fatal(1, "hold");
    #7  assert (q == 8'h33) else $fatal(1, "second load");
    reset = 1; #2 assert (q == 8'h33) else $fatal(1, "reset waits");
    #8  assert (q == 0) else $fatal(1, "reset");
    $display("ok"); $finish;
  end
endmodule
