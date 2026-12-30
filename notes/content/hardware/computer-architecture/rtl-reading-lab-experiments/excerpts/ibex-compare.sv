// Copyright lowRISC contributors; 2018 ETH Zurich and University of Bologna
// Apache-2.0
// lowRISC/ibex at 3250d994
// rtl/ibex_alu.sv, lines 136-142

always_comb begin
  if ((operand_a_i[31] ^ operand_b_i[31]) == 1'b0) begin
    is_greater_equal = (adder_result[31] == 1'b0);
  end else begin
    is_greater_equal = operand_a_i[31] ^ (cmp_signed);
  end
end
