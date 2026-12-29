// The same input into detect11 (Moore) and its Mealy version,
// each read just before the end of every half cycle.
module detect11_mealy (input  logic clk, reset, w,
                       output logic z);
  enum logic {A, B} ps, ns;

  always_comb begin
    ns = A;
    if (w) ns = B;
  end

  assign z = (ps == B) && w;

  always_ff @(posedge clk)
    if (reset) ps <= A;
    else       ps <= ns;
endmodule

module trace;
  logic clk = 0, reset = 1, w = 0, moore, mealy;
  logic [1:9]  in = 9'b0_1001_1100;
  logic [1:18] c, i, a, b;
  detect11       u1 (.clk, .reset, .w, .z(moore));
  detect11_mealy u2 (.clk, .reset, .w, .z(mealy));
  always #5 clk = ~clk;

  // A cycle starts at a rising edge; w changes at the falling edge
  // in its middle, and the next rising edge reads it.
  initial begin
    @(posedge clk);
    for (int n = 1; n <= 9; n++) begin
      #4 c[2*n-1] = clk; i[2*n-1] = w; a[2*n-1] = moore; b[2*n-1] = mealy;
      @(negedge clk) reset = 0; w = in[n];
      #4 c[2*n]   = clk; i[2*n]   = w; a[2*n]   = moore; b[2*n]   = mealy;
      @(posedge clk);
    end
    $display("clk   %b\nw     %b\nMoore %b\nMealy %b", c, i, a, b);
    $finish(0);
  end
endmodule
