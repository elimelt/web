module AOI (F, A, B, C, D);
  output logic F;
  input logic A, B, C, D;
  logic AB, CD, O;  // internal signals

  // kind, name, (output, inputs)
  and a1 (AB, A, B);
  and a2 (CD, C, D);
  or  o1 (O, AB, CD);
  not n1 (F, O);
endmodule
