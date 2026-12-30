// Combinational log-depth reduction tree: sums N (power-of-two)
// WIDTH-bit lanes down to one WIDTH-bit result in log2(N) adder stages.
module reduction_tree #(
    parameter int WIDTH = 32,
    parameter int N     = 8   // must be a power of two
)(
    input  logic [WIDTH-1:0] lanes [N],
    output logic [WIDTH-1:0] sum
);
  localparam int STAGES = $clog2(N);

  // stage[0] holds the raw inputs; stage[STAGES] holds the final sum
  logic [WIDTH-1:0] stage [STAGES+1][N];

  for (genvar i = 0; i < N; i++) begin : gen_load
    assign stage[0][i] = lanes[i];
  end

  for (genvar s = 0; s < STAGES; s++) begin : gen_stage
    localparam int COUNT = N >> (s+1);
    for (genvar i = 0; i < COUNT; i++) begin : gen_add
      assign stage[s+1][i] = stage[s][2*i] + stage[s][2*i+1];
    end
  end

  assign sum = stage[STAGES][0];
endmodule
