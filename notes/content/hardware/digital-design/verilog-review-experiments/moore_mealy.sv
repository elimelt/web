// The same input into detect11 (Moore) and its Mealy version,
// each read just before the clock edge that ends the cycle.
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
  logic [0:7] in = 8'b0110_1110, a, b;
  detect11       u1 (.clk, .reset, .w, .z(moore));
  detect11_mealy u2 (.clk, .reset, .w, .z(mealy));
  always #5 clk = ~clk;

  initial begin
    @(negedge clk) reset = 0;
    for (int i = 0; i < 8; i++) begin
      w = in[i];
      #4 a[i] = moore; b[i] = mealy;
      @(negedge clk);
    end
    $write("cycle "); for (int i = 0; i < 8; i++) $write(" %0d", i + 1);
    $write("\nw     "); for (int i = 0; i < 8; i++) $write(" %b", in[i]);
    $write("\nMoore "); for (int i = 0; i < 8; i++) $write(" %b", a[i]);
    $write("\nMealy "); for (int i = 0; i < 8; i++) $write(" %b", b[i]);
    $write("\n");
    $finish(0);
  end
endmodule
