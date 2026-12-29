// Copyright 2018 - 2019 ETH Zurich and University of Bologna; 2023 Thales; 2024 PlanV Technologies
// Solderpad Hardware License 2.0
// openhwgroup/cva6 at e4184b665b7c777224688e8973167c8c5842762a
// core/frontend/bht.sv, lines 105-106, 109-109, 112-114, 117-118

always_ff @(posedge clk_i or negedge rst_ni) begin
  if (!rst_ni) begin
        // [2 lines left out]
        bht_q[i][j] <= '0;
        // [2 lines left out]
  end else begin
    // evict all entries
    if (flush_bp_i) begin
          // [2 lines left out]
          bht_q[i][j].valid <= 1'b0;
          bht_q[i][j].saturation_counter <= 2'b10;
