// Binary (Stein) GCD in the same controller/datapath template as gcd.sv.
// S_calc removes factors of two and subtracts odd operands; S_shift
// restores the k common factors of two, one per cycle.
module gcdb_controller(
    input  logic clk, reset, start,
    input  logic a_eq_b, a_gt_b, a_odd, b_odd, k_zero,  // status
    output logic ready,
    output logic load, half_ab, half_a, half_b, sub_a, sub_b, dbl  // control
);
  enum logic [1:0] {S_idle, S_calc, S_shift} ps, ns;

  always_ff @(posedge clk)
    if (reset) ps <= S_idle;
    else       ps <= ns;

  always_comb begin
    ns = ps;
    case (ps)
      S_idle:  if (start)  ns = S_calc;
      S_calc:  if (a_eq_b) ns = S_shift;
      S_shift: if (k_zero) ns = S_idle;
      default: ns = S_idle;
    endcase
  end

  logic calc;
  assign calc    = (ps == S_calc) & ~a_eq_b;
  assign ready   = (ps == S_idle);
  assign load    = (ps == S_idle) & start;
  assign half_ab = calc & ~a_odd & ~b_odd;
  assign half_a  = calc & ~a_odd &  b_odd;
  assign half_b  = calc &  a_odd & ~b_odd;
  assign sub_a   = calc &  a_odd &  b_odd &  a_gt_b;
  assign sub_b   = calc &  a_odd &  b_odd & ~a_gt_b;
  assign dbl     = (ps == S_shift) & ~k_zero;
endmodule

module gcdb_datapath #(parameter W=8, K=$clog2(W)+1)(
    input  logic clk,
    input  logic [W-1:0] x, y,
    output logic [W-1:0] result,
    input  logic load, half_ab, half_a, half_b, sub_a, sub_b, dbl,
    output logic a_eq_b, a_gt_b, a_odd, b_odd, k_zero
);
  logic [W-1:0] a, b;
  logic [K-1:0] k;
  logic [W-1:0] diff;
  assign diff = sub_a ? a - b : b - a;   // one shared subtractor

  always_ff @(posedge clk)
    if (load) begin a <= x; b <= y; k <= '0; end
    else if (half_ab) begin a <= a >> 1; b <= b >> 1; k <= k + 1'b1; end
    else if (half_a)  a <= a >> 1;
    else if (half_b)  b <= b >> 1;
    else if (sub_a)   a <= diff >> 1;
    else if (sub_b)   b <= diff >> 1;
    else if (dbl) begin a <= a << 1; k <= k - 1'b1; end

  assign result = a;
  assign a_eq_b = (a == b);
  assign a_gt_b = (a > b);
  assign a_odd  = a[0];
  assign b_odd  = b[0];
  assign k_zero = (k == '0);
endmodule

module gcdb #(parameter W=8)(
    input  logic clk, reset, start,
    input  logic [W-1:0] x, y,
    output logic ready,
    output logic [W-1:0] result
);
  logic load, half_ab, half_a, half_b, sub_a, sub_b, dbl;
  logic a_eq_b, a_gt_b, a_odd, b_odd, k_zero;
  gcdb_controller c_unit (.*);
  gcdb_datapath #(W) d_unit (.*);
endmodule
