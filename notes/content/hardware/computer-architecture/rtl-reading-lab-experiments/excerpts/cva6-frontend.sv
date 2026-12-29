// Copyright 2018 ETH Zurich and University of Bologna
// Solderpad Hardware License 0.51
// openhwgroup/cva6 at e4184b665b7c777224688e8973167c8c5842762a
// core/frontend/frontend.sv, lines 270-272, 274-277, 279-279

// if we have a valid dynamic prediction use it
if (bht_prediction_shifted[i].valid) begin
  taken_rvi_cf[i] =
    rvi_branch[i] & bht_prediction_shifted[i].taken;
  // [1 line left out]
  // otherwise default to static prediction
end else begin
  // set if immediate is negative - static prediction
  taken_rvi_cf[i] =
    rvi_branch[i] & rvi_imm[i][CVA6Cfg.VLEN-1];
  // [1 line left out]
end
