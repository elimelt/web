`timescale 1ns/1ns
module AOI (F, A, B, C, D);
    output logic F;
    input logic A, B, C, D;
    logic [2:0] w;
    assign #1 w[0] = A & B;
    assign #1 w[1] = C & D;
    assign #1 w[2] = w[0] | w[1];
    assign #1 F = ~w[2];
endmodule

module MUX2 (V, SEL, I, J);
    output logic V;
    input logic SEL, I, J;
    logic SELN, VN;
    assign #1 SELN = ~SEL;
    AOI G2 (.F(VN), .A(I), .B(SEL), .C(SELN), .D(J));
    assign #1 V = ~VN;
endmodule
