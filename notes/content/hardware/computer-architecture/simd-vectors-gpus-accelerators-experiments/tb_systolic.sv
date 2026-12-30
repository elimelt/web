// An M x N grid of systolic_mac_cell multiplies R pairs of matrices, one pair
// directly behind the other. Row i of A and column j of B enter i and j cycles
// late, and the clear of cell (i, j) comes i + j cycles late with them.
// Every sum is compared in the cycle its cell finishes it.
module tb_systolic;
  parameter int M = 3, N = 3, K = 4, R = 1;
  localparam int T = R*K + M + N - 2;
  localparam int W = 16;

  logic clk = 0, rst_n = 0;
  always #5 clk = ~clk;

  // what the memory hands over (_d), and the registers that drive the grid
  logic [M*W-1:0]   a_d = '0, a = '0;
  logic [N*W-1:0]   b_d = '0, b = '0;
  logic [M+N-2:0]   clear_d = '0, clear = '0;
  always_ff @(posedge clk) begin a <= a_d; b <= b_d; clear <= clear_d; end

  logic [M*(N+1)*W-1:0] right;
  logic [(M+1)*N*W-1:0] down;
  logic [M*N*32-1:0]    c;
  logic [M*N-1:0]       active;  // both operands present: none of them is 0
  for (genvar i = 0; i < M; i++) begin : gen_left
    assign right[i*(N+1)*W +: W] = a[i*W +: W];
  end
  for (genvar j = 0; j < N; j++) begin : gen_top
    assign down[j*W +: W] = b[j*W +: W];
  end
  for (genvar i = 0; i < M; i++) begin : gen_row
    for (genvar j = 0; j < N; j++) begin : gen_col
      systolic_mac_cell cell_ij (
        .clk, .rst_n, .clear_acc(clear[i+j]),
        .a_in (right[(i*(N+1)+j)*W +: W]),
        .a_out(right[(i*(N+1)+j+1)*W +: W]),
        .b_in (down[(i*N+j)*W +: W]),
        .b_out(down[((i+1)*N+j)*W +: W]),
        .c_out(c[(i*N+j)*32 +: 32]));
      assign active[i*N+j] = |cell_ij.product;
    end
  end

  logic [W-1:0] A [0:R*M*K-1];
  logic [W-1:0] B [0:R*K*N-1];
  logic [31:0]  want;
  int z, q, busy, total = 0, checked = 0, bad = 0;

  initial begin
    for (int x = 0; x < R*M*K; x++) A[x] = W'($urandom) | 1;
    for (int x = 0; x < R*K*N; x++) B[x] = W'($urandom) | 1;
    @(negedge clk); rst_n = 1;
    $write("busy cells:");
    for (int t = 0; t <= T; t++) begin
      a_d = '0; b_d = '0; clear_d = '0;
      for (int i = 0; i < M; i++) begin
        z = t - i;
        if (z >= 0 && z < R*K) a_d[i*W +: W] = A[(z/K)*M*K + i*K + z%K];
      end
      for (int j = 0; j < N; j++) begin
        z = t - j;
        if (z >= 0 && z < R*K) b_d[j*W +: W] = B[(z/K)*K*N + (z%K)*N + j];
      end
      for (int d = 0; d < M+N-1; d++) begin
        z = t - d;
        clear_d[d] = (z >= 0) && (z % K == 0);
      end
      @(negedge clk);
      busy = $countones(active);  // cells multiplying in cycle t
      // the edge just passed ended cycle t-1, so its sums can be read
      for (int i = 0; i < M; i++)
        for (int j = 0; j < N; j++) begin
          z = t - 1 - i - j;
          if (z >= 0 && z < R*K && z % K == K-1) begin
            q = z / K; want = 0;
            for (int k = 0; k < K; k++)
              want += 32'(A[q*M*K + i*K + k]) * 32'(B[q*K*N + k*N + j]);
            checked++;
            if (c[(i*N+j)*32 +: 32] !== want) bad++;
          end
        end
      if (t < T && T <= 24) $write(" %0d", busy);
      total += busy;
    end
    $display("%s", T <= 24 ? "" : " (not listed)");
    $display("systolic %0dx%0d K=%0d products=%0d: %0d cycles, %0d%% busy, sums=%0d wrong=%0d",
             M, N, K, R, T, (100*total + M*N*T/2) / (M*N*T), checked, bad);
    $finish;
  end
endmodule
