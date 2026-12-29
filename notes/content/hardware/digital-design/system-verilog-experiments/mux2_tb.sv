module MUX2_tb;
  logic SEL, I, J;  // we drive these
  logic V;          // the MUX2 drives this

  MUX2 dut (.V(V), .SEL(SEL), .I(I), .J(J));

  initial begin
    for (int i = 0; i < 8; i++) begin
      {SEL, I, J} = i;
      #10;
      if (V !== (SEL ? I : J))
        $error("SEL=%b I=%b J=%b V=%b", SEL, I, J, V);
    end
    $display("done");
  end
endmodule
