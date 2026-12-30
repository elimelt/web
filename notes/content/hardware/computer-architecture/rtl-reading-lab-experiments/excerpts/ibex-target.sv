// Copyright lowRISC contributors; 2018 ETH Zurich and University of Bologna
// Apache-2.0
// lowRISC/ibex at 3250d994
// rtl/ibex_ex_block.sv, lines 94-94, 98-98, 101-102, 109-110

if (BranchTargetALU) begin : g_branch_target_alu
  // [3 lines left out]
  assign bt_alu_result   =
    bt_a_operand_i + bt_b_operand_i;
  // [2 lines left out]
  assign branch_target_o = bt_alu_result[31:0];
end else begin : g_no_branch_target_alu
  // [6 lines left out]
  assign branch_target_o = alu_adder_result_ex_o;
end
