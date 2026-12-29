module AOI (output logic F, input logic A, B, C, D);
  assign F = ~((A & B) | (C & D));
endmodule
