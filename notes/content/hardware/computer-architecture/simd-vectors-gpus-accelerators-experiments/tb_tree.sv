// Sums random vectors with reduction_tree, between registers on both sides.
module tb_tree;
  localparam int N = 8;
  logic clk = 0;
  always #5 clk = ~clk;

  logic [31:0] next [N], lanes [N];
  logic [31:0] sum, sum_q, want;
  int bad = 0;

  for (genvar i = 0; i < N; i++) begin : gen_in
    always_ff @(posedge clk) lanes[i] <= next[i];
  end
  always_ff @(posedge clk) sum_q <= sum;
  reduction_tree #(.WIDTH(32), .N(N)) dut (.lanes(lanes), .sum(sum));

  initial begin
    for (int n = 0; n < 1000; n++) begin
      @(negedge clk);
      want = 0;
      for (int i = 0; i < N; i++) begin next[i] = $urandom; want += next[i]; end
      @(negedge clk); @(negedge clk);
      if (sum_q !== want) bad++;
    end
    $display("tree: 1000 sums, wrong=%0d", bad);
    $finish;
  end
endmodule
