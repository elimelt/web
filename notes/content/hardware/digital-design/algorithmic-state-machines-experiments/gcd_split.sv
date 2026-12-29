// The test and the subtraction in states of their own.
module gcd_split #(parameter W=8)(
    input  logic clk, reset, start,
    input  logic [W-1:0] x, y,
    output logic ready,
    output logic [W-1:0] result
);
  enum logic [1:0] {S_idle, S_test, S_sub} ps;
  logic [W-1:0] a, b;

  always_ff @(posedge clk)
    if (reset) ps <= S_idle;
    else case (ps)
      S_idle: if (start) begin
        a <= x; b <= y; ps <= S_test;
      end
      S_test: ps <= (a == b) ? S_idle : S_sub;
      S_sub: begin
        if (a > b) a <= a - b;
        else       b <= b - a;
        ps <= S_test;
      end
      default: ps <= S_idle;
    endcase

  assign ready  = (ps == S_idle);
  assign result = a;
endmodule
