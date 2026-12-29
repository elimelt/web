// Copyright 2018 - 2019 ETH Zurich and University of Bologna; 2023 Thales; 2024 PlanV Technologies
// Solderpad Hardware License 2.0
// openhwgroup/cva6 at e4184b665b7c777224688e8973167c8c5842762a
// core/frontend/bht.sv, lines 105-125

always_ff @(posedge clk_i or negedge rst_ni) begin
  if (!rst_ni) begin
    for (int unsigned i = 0; i < NR_ROWS; i++) begin
      for (int j = 0; j < CVA6Cfg.INSTR_PER_FETCH; j++) begin
        bht_q[i][j] <= '0;
      end
    end
  end else begin
    // evict all entries
    if (flush_bp_i) begin
      for (int i = 0; i < NR_ROWS; i++) begin
        for (int j = 0; j < CVA6Cfg.INSTR_PER_FETCH; j++) begin
          bht_q[i][j].valid <= 1'b0;
          bht_q[i][j].saturation_counter <= 2'b10;
        end
      end
    end else begin
      bht_q <= bht_d;
    end
  end
end
