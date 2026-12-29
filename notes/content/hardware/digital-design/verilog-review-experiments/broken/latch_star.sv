module l (input logic en, d, output logic q); always @(*) if (en) q = d; endmodule
