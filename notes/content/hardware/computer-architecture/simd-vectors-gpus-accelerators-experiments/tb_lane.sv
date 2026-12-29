// Drives masked_alu_lane from registers with random operands and compares
// every result with a one-line model.
module tb_lane;
  logic clk = 0, rst_n = 0;
  always #5 clk = ~clk;

  logic [1:0]  op_d, op;
  logic [31:0] a_d, b_d, old_d, a, b, old_value, result, want;
  logic        mask_d, mask;
  int bad = 0, dropped = 0;

  always_ff @(posedge clk) begin
    op <= op_d; a <= a_d; b <= b_d; old_value <= old_d; mask <= mask_d;
  end
  masked_alu_lane dut (.*);

  initial begin
    @(negedge clk); rst_n = 1;
    for (int n = 0; n < 1000; n++) begin
      op_d = 2'($urandom); a_d = $urandom; b_d = $urandom;
      old_d = $urandom; mask_d = 1'($urandom);
      @(negedge clk); @(negedge clk);
      case (op_d)
        2'b00:   want = a_d + b_d;
        2'b01:   want = a_d - b_d;
        2'b10:   want = a_d & b_d;
        default: want = a_d | b_d;
      endcase
      // the adder has worked either way: its output is right even when unused
      if (dut.alu_out !== want) bad++;
      if (!mask_d) begin want = old_d; dropped++; end
      if (result !== want) bad++;
    end
    $display("lane: 1000 cases, %0d masked off, wrong=%0d", dropped, bad);
    $finish;
  end
endmodule
