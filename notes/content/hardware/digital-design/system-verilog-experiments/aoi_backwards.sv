module AOI (output logic F, input logic A, B, C, D);
  logic AB, CD, O;

assign F  = ~O;
assign O  = AB | CD;
assign CD = C & D;
assign AB = A & B;

endmodule
