module MUX2 (V, SEL, I, J);
  output logic V;
  input logic SEL, I, J;
  logic SELN, VN;

  not G1 (SELN, SEL);
  // Explicit (named) port assignment,
  // so port order doesn't matter.
  AOI G2 (.F(VN), .A(I), .B(SEL),
          .C(SELN), .D(J));
  not G3 (V, VN);
endmodule
