// Prints n in every cycle of each chart: name, state, n.
module count_tb;
  logic clk = 0, reset = 1, start = 0;
  logic r[4]; logic [3:0] n[4];
  count_first u0(clk, reset, start, r[0], n[0]);
  count_next  u1(clk, reset, start, r[1], n[1]);
  count_exit  u2(clk, reset, start, r[2], n[2]);
  count_split u3(clk, reset, start, r[3], n[3]);
  always #5 clk = ~clk;
  initial begin
    @(negedge clk); reset = 0; start = 1;
    @(negedge clk); start = 0;
    for (int c = 1; c < 9; c++) begin
      $display("%0d first %0d %0d next %0d %0d exit %0d %0d split %0d %0d", c,
        u0.ps, n[0], u1.ps, n[1], u2.ps, n[2], u3.ps, n[3]);
      @(negedge clk);
    end
    $finish;
  end
endmodule
