// All 65,025 pairs through the four circuits. A line per pair:
// x y split together pair binary, in cycles from start to ready.
module schedules_tb;
  logic clk = 0, reset = 1, start = 0;
  logic [7:0] x, y;
  logic r[4]; logic [7:0] g[4]; int c[4]; int bad = 0;
  gcd_split #(8) u0(clk, reset, start, x, y, r[0], g[0]);
  gcd       #(8) u1(clk, reset, start, x, y, r[1], g[1]);
  gcd_pair  #(8) u2(clk, reset, start, x, y, r[2], g[2]);
  gcdb      #(8) u3(clk, reset, start, x, y, r[3], g[3]);
  always #5 clk = ~clk;
  function automatic int euclid(int p, int q);
    int t;
    while (q != 0) begin t = p % q; p = q; q = t; end
    return p;
  endfunction
  initial begin
    @(negedge clk); reset = 0;
    for (int i = 1; i < 256; i++) for (int j = 1; j < 256; j++) begin
      x = i; y = j; start = 1; @(negedge clk); start = 0;
      for (int k = 0; k < 4; k++) c[k] = 0;
      for (int t = 1; !(r[0] & r[1] & r[2] & r[3]); t++) begin
        for (int k = 0; k < 4; k++) if (!r[k]) c[k] = t;
        @(negedge clk);
      end
      for (int k = 0; k < 4; k++) if (g[k] != euclid(i, j)) bad++;
      $display("%0d %0d %0d %0d %0d %0d", i, j, c[0]+1, c[1]+1, c[2]+1, c[3]+1);
    end
    $display("wrong results %0d", bad);
    $finish;
  end
endmodule
