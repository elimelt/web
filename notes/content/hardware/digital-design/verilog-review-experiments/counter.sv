module counter #(parameter N = 8)
                (input  logic clk, reset,
                 output logic [N-1:0] q);
  always_ff @(posedge clk)
    if (reset) q <= '0;
    else       q <= q + 1'b1;
endmodule

// every way of connecting it, and two mistakes
module counter_tb;
  logic clk = 0, reset = 1;
  logic [7:0]  q, q1, q4, swapped, typo;
  logic [15:0] q2;
  logic [2:0][3:0] row;
  counter            u1 (clk, reset, q1);
  counter #(.N(16))  u2 (.clk(clk), .reset(reset), .q(q2));
  counter            u3 (.clk, .reset, .q);
  counter            u5 (reset, clk, swapped);
  counter            u6 (.clk(clk), .reset(rset), .q(typo));
  for (genvar i = 0; i < 3; i++) begin : g
    counter #(.N(4)) u (.clk, .reset, .q(row[i]));
  end
  always #5 clk = ~clk;
  initial begin
    repeat (2) @(negedge clk);
    reset = 0;
    repeat (300) @(negedge clk);
    $display("after 300 edges");
    $display("by position        %0d", q1);
    $display("by name, N = 16    %0d", q2);
    $display("by matching name   %0d", q);
    $display("clk, reset swapped %b", swapped);
    $display("reset misspelled   %b", typo);
    $display("three 4-bit copies %0d %0d %0d", row[2], row[1], row[0]);
    $display("by their labels    %0d %0d %0d", g[2].u.q, g[1].u.q, g[0].u.q);
    $finish(0);
  end
endmodule

module star;
  logic clk, reset;
  logic [7:0] q;
  counter u4 (.*);
endmodule
