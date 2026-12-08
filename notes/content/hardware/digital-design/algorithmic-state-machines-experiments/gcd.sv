// The GCD circuit from the note's SystemVerilog section, verbatim.
module gcd_controller(
    input  logic clk, reset, start,      // input signals
    input  logic a_eq_b, a_gt_b,         // status signals
    output logic ready,                  // status indicator
    output logic load, sub_a, sub_b      // control signals
);
  // state names
  enum logic {S_idle, S_calc} ps, ns;

  // state register with synchronous reset
  always_ff @(posedge clk)
    if (reset) ps <= S_idle;
    else       ps <= ns;

  // next-state logic
  always_comb begin
    ns = ps;                             // default: stay
    case (ps)
      S_idle: if (start)  ns = S_calc;
      S_calc: if (a_eq_b) ns = S_idle;
    endcase
  end

  // output assignment
  assign ready = (ps == S_idle);                    // Moore
  assign load  = (ps == S_idle) & start;            // Mealy
  assign sub_a = (ps == S_calc) & ~a_eq_b &  a_gt_b;
  assign sub_b = (ps == S_calc) & ~a_eq_b & ~a_gt_b;
endmodule

module gcd_datapath #(parameter W=8)(
    input  logic clk,
    input  logic [W-1:0] x, y,           // input data
    output logic [W-1:0] result,         // output data
    input  logic load, sub_a, sub_b,     // control signals
    output logic a_eq_b, a_gt_b          // status signals
);
  // registers
  logic [W-1:0] a, b;

  // register transfers, one per control signal
  always_ff @(posedge clk)
    if      (load)  begin a <= x; b <= y; end
    else if (sub_a) a <= a - b;
    else if (sub_b) b <= b - a;

  // output and status assignments
  assign result = a;
  assign a_eq_b = (a == b);
  assign a_gt_b = (a > b);
endmodule

module gcd #(parameter W=8)(
    input  logic clk, reset, start,
    input  logic [W-1:0] x, y,
    output logic ready,
    output logic [W-1:0] result
);
  logic load, sub_a, sub_b, a_eq_b, a_gt_b;
  gcd_controller c_unit (.*);
  gcd_datapath #(W) d_unit (.*);
endmodule
