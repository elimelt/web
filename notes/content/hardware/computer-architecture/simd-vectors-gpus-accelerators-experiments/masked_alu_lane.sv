// A single masked ALU lane: computes op(a, b) and writes it to `result`
// only when `mask` is asserted. When mask is deasserted, `result`
// takes `old_value` (RVV mask-undisturbed, AVX-512 merge-masking).
module masked_alu_lane #(
    parameter int WIDTH = 32
)(
    input  logic                  clk,
    input  logic                  rst_n,
    input  logic [1:0]            op,        // 00=add, 01=sub, 10=and, 11=or
    input  logic [WIDTH-1:0]      a,
    input  logic [WIDTH-1:0]      b,
    input  logic [WIDTH-1:0]      old_value, // value to hold when masked off
    input  logic                  mask,      // 1 = lane active
    output logic [WIDTH-1:0]      result
);
  logic [WIDTH-1:0] alu_out;

  always_comb begin
    unique case (op)
      2'b00:   alu_out = a + b;
      2'b01:   alu_out = a - b;
      2'b10:   alu_out = a & b;
      default: alu_out = a | b;
    endcase
  end

  logic [WIDTH-1:0] next_result;
  assign next_result = mask ? alu_out : old_value;

  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) result <= '0;
    else        result <= next_result;
  end
endmodule
