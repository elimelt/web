// Kogge-Stone $lcu for Yosys techmap, for versions that don't ship one:
// every bit joins its span with the one 1, 2, 4, ... places below it.
// Same interface as _90_lcu_brent_kung in Yosys's techmap.v.
(* techmap_celltype = "$lcu" *)
module _80_lcu_kogge_stone (P, G, CI, CO);
	parameter WIDTH = 2;
	(* force_downto *) input [WIDTH-1:0] P, G;
	input CI;
	(* force_downto *) output [WIDTH-1:0] CO;
	integer i, j;
	(* force_downto *) reg [WIDTH-1:0] p, g;
	wire [1023:0] _TECHMAP_DO_ = "proc; opt -fast";
	always @* begin
		p = P;
		g = G;
		g[0] = g[0] | (P[0] & CI);
		for (i = 1; i < WIDTH; i = i * 2)
			for (j = WIDTH - 1; j >= i; j = j - 1) begin
				g[j] = g[j] | p[j] & g[j-i];
				p[j] = p[j] & p[j-i];
			end
	end
	assign CO = g;
endmodule
