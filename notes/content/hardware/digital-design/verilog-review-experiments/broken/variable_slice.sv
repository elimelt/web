module t; logic [31:0] b; int i = 2; logic [3:0] n;
  initial n = b[4*i+3 : 4*i];
endmodule
