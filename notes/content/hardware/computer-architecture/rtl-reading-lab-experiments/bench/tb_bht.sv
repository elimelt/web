// The real CVA6 bht.sv under a loop whose branch is taken seven times and then
// falls through, run twice: once after reset, once after a flush.
module tb;
  function automatic config_pkg::cva6_cfg_t mk();
    config_pkg::cva6_cfg_t c = config_pkg::cva6_cfg_empty;
    c.VLEN = 39; c.INSTR_PER_FETCH = 2; c.RVC = 1; c.FpgaEn = 0; c.DebugEn = 0;
    return c;
  endfunction
  localparam config_pkg::cva6_cfg_t C = mk();
  typedef struct packed { logic valid; logic [38:0] pc; logic taken; } upd_t;

  logic clk = 0, rst = 0, flush = 0;
  upd_t u = '0;
  logic [38:0] vpc = 39'h1000;
  ariane_pkg::bht_prediction_t [1:0] p;
  bht #(.CVA6Cfg(C), .bht_update_t(upd_t), .NR_ENTRIES(128)) d (
      .clk_i(clk), .rst_ni(rst), .flush_bp_i(flush), .debug_mode_i(1'b0),
      .vpc_i(vpc), .bht_update_i(u), .bht_prediction_o(p));

  task tick; #1 clk = 1; #1 clk = 0; #1; endtask

  logic guess, taken;
  task runs(string name);
    for (int i = 0; i < 16; i++) begin
      taken = i % 8 != 7;
      // frontend.sv 271-279: no valid entry, then the sign of the offset decides,
      // and a loop's branch jumps backward
      guess = p[0].valid ? p[0].taken : 1'b1;
      $display("%s %0d %0d %b %0d %0d", name, i + 1, p[0].valid,
               d.bht_q[d.index][0].saturation_counter, guess, taken);
      u.valid = 1; u.pc = vpc; u.taken = taken; tick;
      u.valid = 0; tick;
    end
  endtask

  initial begin
    tick; rst = 1; tick; runs("reset");
    flush = 1; tick; flush = 0; runs("flush");
    $finish;
  end
endmodule
