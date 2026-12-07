// Serial (ripple-carry) $lcu for Yosys techmap: the carry into bit j is
// G[j] | P[j] & carry[j-1], one stage per bit. Same interface as
// _90_lcu_brent_kung in Yosys's techmap.v, so only the carry network differs.
(* techmap_celltype = "$lcu" *)
module _80_lcu_ripple (P, G, CI, CO);
	parameter WIDTH = 2;
	(* force_downto *) input [WIDTH-1:0] P, G;
	input CI;
	(* force_downto *) output [WIDTH-1:0] CO;
	integer j;
	(* force_downto *) reg [WIDTH-1:0] g;
	wire [1023:0] _TECHMAP_DO_ = "proc; opt -fast";
	always @* begin
		g = G;
		g[0] = g[0] | (P[0] & CI);
		for (j = 1; j < WIDTH; j = j + 1)
			g[j] = g[j] | P[j] & g[j-1];
	end
	assign CO = g;
endmodule
