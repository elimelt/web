// The mux with a delay of its own for each gate, in all 729
// ways to give six gates 1, 2 or 3 ns, plus the upper AND at 4.
// One line each: the delays, then V's moves after SEL falls and
// rises, without and with the extra term I & J.
`timescale 1ns/1ns
module mux_d #(parameter N=1, U=1, L=1, O=1, F=1, G=1, T=0)
             (input logic SEL, output logic V);
    logic n, u, l, x, o, f;
    assign #N n = ~SEL;
    assign #U u = SEL;
    assign #L l = n;
    assign x = T;
    assign #O o = u | l | x;
    assign #F f = ~o;
    assign #G V = ~f;
endmodule

module probe #(parameter N=1, U=1, L=1, O=1, F=1, G=1)
              (input logic SEL);
    logic p, q;
    mux_d #(N,U,L,O,F,G,0) plain (SEL, p);
    mux_d #(N,U,L,O,F,G,1) extra (SEL, q);
    int fall0=0, fall1=0, rise0=0, rise1=0, more=0;
    always @(p) if ($time >= 130) begin
        if (p) rise1 = $time - 130; else rise0 = $time - 130;
    end else if ($time >= 100) begin
        if (p) fall1 = $time - 100; else fall0 = $time - 100;
    end
    always @(q) if ($time >= 100) more++;
    initial #170 $display("%0d%0d%0d%0d%0d%0d %0d-%0d %0d-%0d %0d",
        N,U,L,O,F,G, fall0,fall1, rise0,rise1, more);
endmodule

module delays_tb;
    logic SEL;
    genvar n, u, l, o, f, g;
    generate
    for (n=1; n<4; n=n+1) for (u=1; u<4; u=u+1)
    for (l=1; l<4; l=l+1) for (o=1; o<4; o=o+1)
    for (f=1; f<4; f=f+1) for (g=1; g<4; g=g+1)
        probe #(n,u,l,o,f,g) p (SEL);
    endgenerate
    probe #(1,4,1,1,1,1) slow (SEL);
    initial begin SEL = 1; #100 SEL = 0; #30 SEL = 1; end
endmodule
