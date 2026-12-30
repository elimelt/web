module ones #(parameter N = 8) (
  input logic [N-1:0] v, output logic [$clog2(N+1)-1:0] n);

always_comb begin
  n = 0;
  for (int i = 0; i < N; i++)
    n = n + v[i];
end

endmodule
