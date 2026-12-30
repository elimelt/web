// Copyright lowRISC contributors; 2018 ETH Zurich and University of Bologna
// Apache-2.0
// lowRISC/ibex at 3250d994
// rtl/ibex_alu.sv, lines 90-90, 95-95, 99-100, 105-107

default:           adder_in_a = {operand_a_i,1'b1};
// [4 lines left out]
assign operand_b_neg = {operand_b_i,1'b0} ^ {33{1'b1}};
// [3 lines left out]
adder_op_b_negate: adder_in_b = operand_b_neg;
default:           adder_in_b = {operand_b_i, 1'b0};
// [4 lines left out]
assign adder_result_ext_o =
  $unsigned(adder_in_a) + $unsigned(adder_in_b);

assign adder_result       = adder_result_ext_o[32:1];
