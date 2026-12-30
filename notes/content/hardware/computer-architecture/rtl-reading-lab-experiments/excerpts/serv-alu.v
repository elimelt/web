// Copyright 2019, Olof Kindgren
// ISC
// olofk/serv at 1.3.0
// rtl/serv_alu.v, lines 28-45, 73-79

reg         cmp_r;

wire        add_cy;
reg [B:0]   add_cy_r;

//Sign-extended operands
wire rs1_sx  = i_rs1[B] & i_cmp_sig;
wire op_b_sx = i_op_b[B]  & i_cmp_sig;

wire [B:0] add_b = i_op_b^{W{i_sub}};

assign {add_cy,result_add}   = i_rs1+add_b+add_cy_r;

wire result_lt = rs1_sx + ~op_b_sx + add_cy;

wire result_eq = !(|result_add) & (cmp_r | i_cnt0);

assign o_cmp = i_cmp_eq ? result_eq : result_lt;
// [27 lines left out]
always @(posedge clk) begin
   add_cy_r    <= {W{1'b0}};
   add_cy_r[0] <= i_en ? add_cy : i_sub;

   if (i_en)
     cmp_r <= o_cmp;
end
