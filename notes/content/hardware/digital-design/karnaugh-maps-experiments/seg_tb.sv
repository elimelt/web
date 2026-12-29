module seg_tb;
  logic [3:0] bcd;
  logic a;
  seg_a dut (.bcd, .a);
  initial for (int i = 0; i < 16; i++) begin
    bcd = i; #1 $display("%0d %b", i, a);
  end
endmodule
