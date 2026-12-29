// Records what every part of toy_partition does in each cycle while all warps
// run the same chain, IMAD R3, R1, R<B>, R3. The figure on the page is drawn by
// a model that must reproduce these lines exactly.
//
// Plusargs: +WARPS=<1..16> +N=<instructions per warp> +B=<middle source, 0..7>
//           +TRACE=<cycles to print>
// A trace line holds: cycle, issue, latch, bank 0 port 0, bank 0 port 1,
// bank 1 port 0, bank 1 port 1, operands, execute 1 to 4. An entry is the
// warp's number, for a read port warp:register, and a dot when idle.
// As in tb_partition.sv, inputs change and outputs are read at the falling edge,
// and every register is compared with an in-order reference at the end.
module tb_waveform;
    localparam int NW = 16, REGS = 8, LANES = 32, WIDTH = 32, PCW = 10;
    localparam int WID = $clog2(NW), RID = $clog2(REGS), VW = LANES * WIDTH, IW = 4 * RID;
    localparam int D = 4;

    logic clk = 1'b0, rst_n = 1'b0, run = 1'b0;
    always #5 clk = ~clk;

    logic [NW-1:0]           has_instr;
    logic [NW*IW-1:0]        instr;
    logic [NW*PCW-1:0]       pc;
    logic                    init_en = 1'b0;
    logic [WID-1:0]          init_warp = '0, dbg_warp = '0;
    logic [RID-1:0]          init_reg = '0, dbg_reg = '0;
    logic [VW-1:0]           init_data = '0, dbg_data;
    logic [NW-1:0]           t_ready;
    logic                    t_issue, t_latch_valid, t_read, t_conflict, t_op_valid, t_wb, idle;
    logic [WID-1:0]          t_issue_warp, t_latch_warp, t_coll_warp, t_op_warp, t_wb_warp;
    logic [D-1:0]            t_exec_valid;
    logic [D*WID-1:0]        t_exec_warp;
    logic [RID-1:0]          t_wb_reg;

    toy_partition #(.NUM_WARPS(NW), .REGS(REGS), .LANES(LANES), .WIDTH(WIDTH),
                    .NUM_BANKS(2), .PORTS(2), .EXEC_DEPTH(D), .PCW(PCW)) dut (.*);

    int warps, n, b, trace;
    logic [IW-1:0]    ins;
    logic [WIDTH-1:0] ref_r [NW][REGS][LANES];

    function automatic logic [31:0] xs32(input logic [31:0] x);
        x ^= x << 13; x ^= x >> 17; x ^= x << 5;
        return x;
    endfunction

    assign ins = {3'd3, 3'd3, 3'(b), 3'd1};      // {d, c, b, a}
    always @(pc or warps or n or run or ins)
        for (int w = 0; w < NW; w++) begin
            has_instr[w] = (w < warps) && (int'(pc[w*PCW +: PCW]) < n);
            instr[w*IW +: IW] = ins;
        end

    int cycles, issued, errors, p0, p1, r;
    logic done;
    string line, port [4];

    initial begin
        if (!$value$plusargs("WARPS=%d", warps)) warps = 1;
        if (!$value$plusargs("N=%d", n))         n = 256;
        if (!$value$plusargs("B=%d", b))         b = 2;
        if (!$value$plusargs("TRACE=%d", trace)) trace = 0;

        for (int w = 0; w < NW; w++)
            for (int q = 0; q < REGS; q++)
                for (int l = 0; l < LANES; l++)
                    ref_r[w][q][l] = xs32(32'(w * 4099 + q * 131 + l + 1));

        @(negedge clk); @(negedge clk); rst_n = 1'b1;
        for (int w = 0; w < NW; w++)
            for (int q = 0; q < REGS; q++) begin
                @(negedge clk);
                init_en = 1'b1; init_warp = WID'(w); init_reg = RID'(q);
                for (int l = 0; l < LANES; l++) init_data[l*WIDTH +: WIDTH] = ref_r[w][q][l];
            end
        @(negedge clk); init_en = 1'b0;

        for (int w = 0; w < warps; w++)
            for (int i = 0; i < n; i++)
                for (int l = 0; l < LANES; l++)
                    ref_r[w][3][l] = ref_r[w][1][l] * ref_r[w][b][l] + ref_r[w][3][l];

        @(negedge clk); run = 1'b1; cycles = 0; issued = 0;
        done = 1'b0;
        while (!done) begin
            #1;
            if (cycles < trace) begin
                for (int k = 0; k < 4; k++) port[k] = ".";
                p0 = 0; p1 = 0;
                for (int j = 0; j < 3; j++)
                    if (dut.u_rf.sel[j]) begin
                        r = int'(dut.u_rf.a_src[j*RID +: RID]);
                        // a register named twice is read once
                        if (!((j > 0 && dut.u_rf.sel[0] && r == int'(dut.u_rf.a_src[0 +: RID]))
                           || (j > 1 && dut.u_rf.sel[1] && r == int'(dut.u_rf.a_src[RID +: RID])))) begin
                            if (r % 2 == 0) begin port[p0] = $sformatf("%0d:%0d", t_coll_warp, r); p0++; end
                            else begin port[2 + p1] = $sformatf("%0d:%0d", t_coll_warp, r); p1++; end
                        end
                    end
                line = $sformatf("%0d", cycles);
                if (t_issue) line = {line, $sformatf(" %0d", t_issue_warp)};       else line = {line, " ."};
                if (t_latch_valid) line = {line, $sformatf(" %0d", t_latch_warp)}; else line = {line, " ."};
                for (int k = 0; k < 4; k++) line = {line, " ", port[k]};
                if (t_op_valid) line = {line, $sformatf(" %0d", t_op_warp)};       else line = {line, " ."};
                for (int s = 0; s < D; s++)
                    if (t_exec_valid[s]) line = {line, $sformatf(" %0d", t_exec_warp[s*WID +: WID])};
                    else line = {line, " ."};
                $display("%s", line);
            end
            if (t_issue) issued++;
            cycles++;
            done = (issued == warps * n && idle && !t_issue) || cycles > 100000;
            @(negedge clk);
        end

        errors = 0;
        for (int w = 0; w < warps; w++)
            for (int q = 0; q < REGS; q++) begin
                dbg_warp = WID'(w); dbg_reg = RID'(q);
                #1;
                for (int l = 0; l < LANES; l++)
                    if (dbg_data[l*WIDTH +: WIDTH] !== ref_r[w][q][l]) errors++;
            end
        $display("RESULT b=%0d warps=%0d n=%0d cycles=%0d wrong_registers=%0d", b, warps, n, cycles, errors);
        $finish;
    end
endmodule
