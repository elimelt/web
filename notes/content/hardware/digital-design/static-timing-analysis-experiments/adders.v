// Register-to-register adder benchmarks for STA on iCE40 (yosys + nextpnr).
// a and b are shift registers fed from one pin, so the design fits any I/O count;
// the timed path is a/b registers -> adder -> s register.
// KIND 0: a + b (yosys maps it to the SB_CARRY chain unless -nocarry)
// KIND 1: explicit ripple-carry, one kept carry net per bit
// KIND 2: explicit Kogge-Stone parallel-prefix carry-lookahead, kept per level
module top #(parameter W = 16, parameter KIND = 0) (input clk, input din, output dout);
  reg [W-1:0] a, b;
  reg [W:0] s;
  wire [W:0] sum;
  always @(posedge clk) begin
    a <= {a[W-2:0], din};
    b <= {b[W-2:0], a[W-1]};
    s <= sum;
  end
  assign dout = ^s;
  generate
    if (KIND == 0) begin : g_plus
      assign sum = a + b;
    end else if (KIND == 1) begin : g_rca
      (* keep *) wire [W:0] c;
      assign c[0] = 1'b0;
      genvar i;
      for (i = 0; i < W; i = i + 1) begin : fa
        assign c[i+1] = (a[i] & b[i]) | (c[i] & (a[i] ^ b[i]));
        assign sum[i] = a[i] ^ b[i] ^ c[i];
      end
      assign sum[W] = c[W];
    end else begin : g_ks
      localparam L = $clog2(W);
      (* keep *) wire [(L+1)*W-1:0] G;
      (* keep *) wire [(L+1)*W-1:0] P;
      genvar i, k;
      for (i = 0; i < W; i = i + 1) begin : pg
        assign G[i] = a[i] & b[i];
        assign P[i] = a[i] ^ b[i];
      end
      for (k = 0; k < L; k = k + 1) begin : lvl
        for (i = 0; i < W; i = i + 1) begin : node
          if (i >= (1 << k)) begin : comb
            assign G[(k+1)*W + i] = G[k*W + i] | (P[k*W + i] & G[k*W + i - (1 << k)]);
            assign P[(k+1)*W + i] = P[k*W + i] & P[k*W + i - (1 << k)];
          end else begin : pass
            assign G[(k+1)*W + i] = G[k*W + i];
            assign P[(k+1)*W + i] = P[k*W + i];
          end
        end
      end
      assign sum[0] = P[0];
      for (i = 1; i < W; i = i + 1) begin : sb
        assign sum[i] = P[i] ^ G[L*W + i - 1];
      end
      assign sum[W] = G[L*W + W - 1];
    end
  endgenerate
endmodule
