module AOI (output logic F, input logic A, B, C, D);

always_comb begin
  F = 1;
  if (A & B) F = 0;
  if (C & D) F = 0;
end

endmodule
