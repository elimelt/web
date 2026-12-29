// Is `a < b` a subtraction? The real ibex_alu.sv and serv_alu.v, and the rules
// of Rocket and BOOM copied into functions, against the simulator's own `<`.
module tb;
  import ibex_pkg::*;

  alu_op_e     op;
  logic [31:0] a, b, r;
  logic [33:0] ext;
  logic        cmp;
  ibex_alu ibex (
      .operator_i(op), .operand_a_i(a), .operand_b_i(b), .instr_first_cycle_i(1'b1),
      .multdiv_operand_a_i('0), .multdiv_operand_b_i('0), .multdiv_sel_i(1'b0),
      .imd_val_q_i('{default: 0}), .imd_val_d_o(), .imd_val_we_o(),
      .adder_result_o(), .adder_result_ext_o(ext), .result_o(r),
      .comparison_result_o(cmp), .is_equal_result_o());

  logic clk = 0, en = 0, cnt0 = 0, is_signed = 0, abit = 0, bbit = 0, lt;
  serv_alu #(.W(1)) serv (
      .clk(clk), .i_en(en), .i_cnt0(cnt0), .o_cmp(lt), .i_sub(1'b1), .i_bool_op(2'b00),
      .i_cmp_eq(1'b0), .i_cmp_sig(is_signed), .i_rd_sel(3'b000),
      .i_rs1(abit), .i_op_b(bbit), .i_buf(1'b0), .o_rd());

  // Rocket, ALU.scala lines 87-95
  function automatic logic rocket(logic [31:0] x, y, logic uns);
    logic [31:0] sum = x + ~y + 1;
    return x[31] == y[31] ? sum[31] : (uns ? y[31] : x[31]);
  endfunction

  // BOOM, functional-unit.scala lines 345-347
  function automatic logic boom(logic [31:0] x, y);
    return (~(x[31] ^ y[31]) & (x < y)) | (x[31] & ~y[31]);
  endfunction

  // SERV sees one bit of each operand per clock, lowest first.
  task serial(input logic s, output logic answer);
    is_signed = s;
    en = 0; #1 clk = 1; #1 clk = 0;
    for (int i = 0; i < 32; i++) begin
      en = 1; cnt0 = i == 0; abit = a[i]; bbit = b[i];
      #1 answer = lt;
      clk = 1; #1 clk = 0;
    end
    en = 0;
  endtask

  int bad = 0, pairs = 200000;
  logic s_lt, u_lt, got;
  initial begin
    for (int k = 0; k < pairs; k++) begin
      a = $urandom; b = $urandom;
      if (k % 5 == 0) begin a = 32'(int'(a) % 4); b = 32'(int'(b) % 4); end
      if (k % 7 == 0) b = a;
      if (k % 11 == 0) b = 32'h80000000;
      if (k % 13 == 0) a = 32'h80000000;
      s_lt = $signed(a) < $signed(b);
      u_lt = a < b;
      op = ALU_LT;  #1 bad += int'(cmp !== s_lt);
      op = ALU_LTU; #1 bad += int'(cmp !== u_lt);
      op = ALU_SUB; #1 bad += int'(r !== a - b);
      op = ALU_ADD; #1 bad += int'(r !== a + b);
      bad += int'(rocket(a, b, 0) !== s_lt) + int'(rocket(a, b, 1) !== u_lt);
      bad += int'(boom(a, b) !== s_lt);
      serial(1, got); bad += int'(got !== s_lt);
      serial(0, got); bad += int'(got !== u_lt);
    end
    $display("%0d pairs, %0d wrong answers", pairs, bad);
    op = ALU_SUB; a = 5; b = 3; #1;
    $display("5 - 3: a,1   %b", ibex.adder_in_a);
    $display("       ~b,1  %b", ibex.adder_in_b);
    $display("       sum  %b, bits 32:1 = %0d", ext, r);
    a = 32'hffffffff; b = 1;
    op = ALU_LT; #1 $write("0xffffffff against 1: blt taken %0d, ", cmp);
    op = ALU_LTU; #1 $display("bltu taken %0d", cmp);
    $finish;
  end
endmodule
