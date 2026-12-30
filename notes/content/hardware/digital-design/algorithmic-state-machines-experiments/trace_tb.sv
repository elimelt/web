// Every cycle of gcd.sv for a few pairs: pair, state, registers, signals.
module trace_tb;
  logic clk = 0, reset = 1, start = 0, ready;
  logic [7:0] x, y, result;
  gcd #(8) u(.*);
  always #5 clk = ~clk;
  task show;
    $display("%0d %0d %0d %0d %0d %b%b%b%b", x, y, u.c_unit.ps,
      u.d_unit.a, u.d_unit.b, ready, u.load, u.sub_a, u.sub_b);
  endtask
  task run(input int p, input int q);
    x = p; y = q; start = 1; #1 show; @(negedge clk);
    start = 0; #1;
    while (!ready) begin show; @(negedge clk); #1; end
    show; @(negedge clk);
  endtask
  initial begin
    @(negedge clk); reset = 0;
    run(12, 18); run(21, 35); run(7, 7);
    run(240, 100); run(1, 9); run(9, 1);
    $finish;
  end
endmodule
