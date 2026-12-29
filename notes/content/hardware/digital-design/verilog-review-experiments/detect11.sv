module detect11 (input  logic clk, reset, w,
                 output logic z);
  // present state, next state
  enum logic [1:0] {A, B, C} ps, ns;

  // next-state logic
  always_comb begin
    ns = A;
    case (ps)
      A: if (w) ns = B;
      B: if (w) ns = C;
      C: if (w) ns = C;
    endcase
  end

  // output logic
  assign z = (ps == C);

  // state register
  always_ff @(posedge clk)
    if (reset) ps <= A;
    else       ps <= ns;
endmodule

module detect11_tb;
  logic clk, reset, w, z;
  detect11 dut (.*);

  initial clk = 0;
  always #5 clk = ~clk;

  initial begin
    // change inputs at falling edges
    reset = 1; w = 0; @(negedge clk);
    reset = 0; w = 1; @(negedge clk);
                      @(negedge clk);
    $display("t=%0t z=%b", $time, z);
    if (z !== 1) $error("z is %b", z);
    $finish;
  end
endmodule
