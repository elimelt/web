// Two subtractions in one cycle: the second pair of subtractors works
// on what comes out of the first, before any register has seen it.
module gcd_step #(parameter W=8)(
    input  logic [W-1:0] a, b,
    output logic [W-1:0] a_next, b_next
);
  assign a_next = (a > b) ? a - b : a;
  assign b_next = (b > a) ? b - a : b;
endmodule

module gcd_pair #(parameter W=8)(
    input  logic clk, reset, start,
    input  logic [W-1:0] x, y,
    output logic ready,
    output logic [W-1:0] result
);
  enum logic {S_idle, S_calc} ps;
  logic [W-1:0] a, b, a1, b1, a2, b2;
  gcd_step #(W) first (a,  b,  a1, b1);
  gcd_step #(W) second(a1, b1, a2, b2);

  always_ff @(posedge clk)
    if (reset) ps <= S_idle;
    else case (ps)
      S_idle: if (start) begin
        a <= x; b <= y; ps <= S_calc;
      end
      S_calc: begin
        a <= a2; b <= b2;
        if (a == b) ps <= S_idle;
      end
    endcase

  assign ready  = (ps == S_idle);
  assign result = a;
endmodule
